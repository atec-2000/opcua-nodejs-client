// ATEC-2000 — Sample OPC UA Client (Node.js)
// ===========================================
// 1. Connects to an OPC UA server (the .NET sample server by default).
// 2. Browses the address space and writes it to a JSON file.
// 3. Creates a subscription and logs live value changes of the demo variables.
//
// Usage:
//   node client.js [endpointUrl]
//   OPCUA_ENDPOINT=opc.tcp://host:4840/... node client.js
//
// Env overrides: OPCUA_ENDPOINT, BROWSE_DEPTH (default 2), NODES_FILE (default nodes.json)

import fs from "node:fs/promises";
import {
  OPCUAClient,
  MessageSecurityMode,
  SecurityPolicy,
  AttributeIds,
  TimestampsToReturn,
  BrowseDirection,
  NodeClass,
} from "node-opcua";

const endpointUrl =
  process.argv[2] ||
  process.env.OPCUA_ENDPOINT ||
  "opc.tcp://127.0.0.1:4840/atec2000/sample/";
const browseDepth = Number(process.env.BROWSE_DEPTH ?? 2);
const nodesFile = process.env.NODES_FILE || "nodes.json";

const OBJECTS_FOLDER = "ns=0;i=85"; // standard "Objects" node
const nodeClassName = (nc) => NodeClass[nc] ?? String(nc);

// --- Recursive browse -------------------------------------------------------
// Walks hierarchical (forward) references from a node, building a tree and
// collecting every Variable found so we know what to subscribe to afterwards.
async function browseChildren(session, nodeId, depth, visited, variables, parentName) {
  const result = await session.browse({
    nodeId,
    browseDirection: BrowseDirection.Forward,
    referenceTypeId: "HierarchicalReferences",
    includeSubtypes: true,
    resultMask: 0x3f, // all fields (nodeClass, browseName, typeDefinition, ...)
  });

  const children = [];
  for (const ref of result.references ?? []) {
    const idStr = ref.nodeId.toString();
    const child = {
      nodeId: idStr,
      browseName: ref.browseName.toString(),
      nodeClass: nodeClassName(ref.nodeClass),
    };

    if (ref.nodeClass === NodeClass.Variable) {
      variables.push({
        nodeId: ref.nodeId,
        name: ref.browseName.name,
        parent: parentName,
      });
    }

    if (depth > 0 && !visited.has(idStr)) {
      visited.add(idStr);
      child.children = await browseChildren(
        session,
        ref.nodeId,
        depth - 1,
        visited,
        variables,
        ref.browseName.name,
      );
    }
    children.push(child);
  }
  return children;
}

function formatValue(dataValue) {
  const v = dataValue.value?.value;
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(3);
  return String(v);
}

async function main() {
  const client = OPCUAClient.create({
    applicationName: "ATEC-2000 Sample OPC UA Client",
    endpointMustExist: false,
    securityMode: MessageSecurityMode.None,
    securityPolicy: SecurityPolicy.None,
    connectionStrategy: { maxRetry: 3, initialDelay: 1000, maxDelay: 5000 },
  });

  console.log(`Connecting to ${endpointUrl} ...`);
  await client.connect(endpointUrl);
  const session = await client.createSession(); // anonymous
  console.log("Session created.\n");

  // --- Step 1: browse and dump to JSON -------------------------------------
  console.log(`Browsing address space (depth ${browseDepth}) ...`);
  const variables = [];
  const tree = {
    endpoint: endpointUrl,
    generatedAt: new Date().toISOString(),
    browseDepth,
    root: {
      nodeId: OBJECTS_FOLDER,
      browseName: "Objects",
      nodeClass: "Object",
      children: await browseChildren(
        session,
        OBJECTS_FOLDER,
        browseDepth,
        new Set([OBJECTS_FOLDER]),
        variables,
        "Objects",
      ),
    },
  };
  await fs.writeFile(nodesFile, JSON.stringify(tree, null, 2));
  console.log(`Wrote ${nodesFile} (${variables.length} variables discovered).\n`);

  // --- Step 2: pick subscription targets -----------------------------------
  // Prefer the demo variables under DemoSignals; otherwise take the first few.
  let targets = variables.filter((v) => v.parent === "DemoSignals");
  if (targets.length === 0) targets = variables.slice(0, 10);

  if (targets.length === 0) {
    console.log("No variables to subscribe to. Done.");
    await session.close();
    await client.disconnect();
    return;
  }

  // --- Step 3: subscribe ----------------------------------------------------
  const subscription = await session.createSubscription2({
    requestedPublishingInterval: 1000,
    requestedMaxKeepAliveCount: 10,
    requestedLifetimeCount: 100,
    maxNotificationsPerPublish: 100,
    publishingEnabled: true,
    priority: 10,
  });
  console.log(
    `Subscription started (id=${subscription.subscriptionId}). ` +
      `Monitoring ${targets.length} variable(s). Press Ctrl+C to stop.\n`,
  );

  for (const t of targets) {
    const item = await subscription.monitor(
      { nodeId: t.nodeId, attributeId: AttributeIds.Value },
      { samplingInterval: 500, discardOldest: true, queueSize: 10 },
      TimestampsToReturn.Both,
    );
    item.on("changed", (dataValue) => {
      const ts = dataValue.sourceTimestamp?.toISOString() ?? "";
      console.log(`${(t.name ?? "").padEnd(14)} = ${formatValue(dataValue).padEnd(8)}  @ ${ts}`);
    });
  }

  // --- Clean shutdown -------------------------------------------------------
  const shutdown = async () => {
    console.log("\nShutting down ...");
    try { await subscription.terminate(); } catch {}
    try { await session.close(); } catch {}
    try { await client.disconnect(); } catch {}
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch(async (err) => {
  console.error("Client error:", err.message);
  process.exit(1);
});
