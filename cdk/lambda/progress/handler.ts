/**
 * Progress-sync Lambda (Pattern 2 Phase ③).
 *
 *   GET  /progress  → the caller's full store (files + resources)
 *   PUT  /progress  → merge a client delta (≤10 KB body), per-entry LWW
 *
 * AuthN is the HTTP API's Cognito JWT authorizer — unauthenticated noise is
 * rejected before Lambda runs; this handler only trusts `claims.sub`.
 * Each incoming entry is stamped with server receive-time (`srvTs`) so the
 * pure merge (cdk/lib/progress-merge.ts) can arbitrate clock-skew ties.
 *
 * DynamoDB layout (one item per entry — per-resource/per-file items make
 * merge-on-conflict concurrency-safe without read-modify-write of a blob):
 *   PK = USER#<sub>   SK = FILE#<path> | RES#<resourceId>   data = JSON entry
 */
import {
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
} from "@aws-sdk/client-dynamodb";
import {
  MAX_BODY_BYTES,
  mergeEntry,
  sanitizeStore,
  type ProgressStore,
} from "../../lib/progress-merge";

const TABLE = process.env.PROGRESS_TABLE || "";
const ddb = new DynamoDBClient({});

interface ApiEvent {
  // HTTP API payload format 2.0: method/path live under requestContext.http;
  // there is NO top-level httpMethod (that's REST/v1 — reading it here once
  // made every authenticated call 404; caught by the smoke test).
  requestContext?: {
    http?: { method?: string; path?: string };
    authorizer?: {
      jwt?: { claims?: Record<string, string> };
      claims?: Record<string, string>;
    };
  };
  httpMethod?: string; // REST/v1 fallback, kept for local/unit invocation
  rawPath?: string;
  body?: string | null;
  isBase64Encoded?: boolean;
}

const json = (statusCode: number, obj: unknown) => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(obj),
});

function userId(event: ApiEvent): string | null {
  const claims = event.requestContext?.authorizer?.jwt?.claims ??
    event.requestContext?.authorizer?.claims;
  const sub = claims?.sub;
  return typeof sub === "string" && sub.length > 0 ? sub : null;
}

async function loadAll(sub: string): Promise<ProgressStore> {
  const store: ProgressStore = { files: {}, resources: {} };
  let startKey: Record<string, unknown> | undefined;
  do {
    const r = await ddb.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: "PK = :u",
      ExpressionAttributeValues: { ":u": { S: `USER#${sub}` } },
      ExclusiveStartKey: startKey as never,
    }));
    for (const item of r.Items ?? []) {
      const sk = item.SK?.S ?? "";
      const raw = item.data?.S;
      if (!raw) continue;
      let entry: unknown;
      try { entry = JSON.parse(raw); } catch { continue; }
      if (sk.startsWith("FILE#")) store.files[sk.slice(5)] = entry as never;
      else if (sk.startsWith("RES#")) store.resources[sk.slice(4)] = entry as never;
    }
    startKey = r.LastEvaluatedKey;
  } while (startKey);
  return sanitizeStore(store);
}

async function loadOne(sub: string, sk: string): Promise<Record<string, unknown> | null> {
  const r = await ddb.send(new GetItemCommand({
    TableName: TABLE,
    Key: { PK: { S: `USER#${sub}` }, SK: { S: sk } },
  }));
  const raw = r.Item?.data?.S;
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export async function handler(event: ApiEvent) {
  const sub = userId(event);
  if (!sub) return json(401, { error: "unauthorized" });
  const method = (event.requestContext?.http?.method || event.httpMethod || "").toUpperCase();
  const now = Date.now();

  try {
    if (method === "GET") {
      const store = await loadAll(sub);
      return json(200, { ...store, serverTime: now });
    }

    if (method === "PUT") {
      const raw = event.isBase64Encoded && event.body
        ? Buffer.from(event.body, "base64").toString("utf8")
        : event.body ?? "";
      if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES)
        return json(413, { error: `payload exceeds ${MAX_BODY_BYTES} bytes — send a smaller delta` });
      let parsed: unknown;
      try { parsed = JSON.parse(raw); } catch { return json(400, { error: "invalid JSON" }); }

      const incoming = sanitizeStore(parsed, now);
      // Stamp server receive-time on every entry (tiebreak authority), then
      // merge per entry against what's stored.
      let written = 0;
      const put = async (kind: "FILE" | "RES", key: string, entry: Record<string, unknown>) => {
        const sk = `${kind}#${key}`;
        const stamped = { ...entry, srvTs: now };
        const current = await loadOne(sub, sk);
        const winner = mergeEntry(current as never, stamped as never);
        if (JSON.stringify(winner) === JSON.stringify(current)) return;
        await ddb.send(new PutItemCommand({
          TableName: TABLE,
          Item: {
            PK: { S: `USER#${sub}` },
            SK: { S: sk },
            data: { S: JSON.stringify(winner) },
          },
        }));
        written++;
      };
      for (const [k, e] of Object.entries(incoming.files)) await put("FILE", k, e as never);
      for (const [k, e] of Object.entries(incoming.resources)) await put("RES", k, e as never);
      return json(200, { ok: true, written, serverTime: now });
    }

    return json(404, { error: "not found" });
  } catch (err) {
    console.error("progress handler error", err);
    return json(500, { error: "internal error" });
  }
}
