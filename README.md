# Sample OPC UA Client (Node.js)

A small **OPC UA client** built with [`node-opcua`](https://github.com/node-opcua/node-opcua)
that demonstrates the typical client workflow:

1. **Connect** to an OPC UA server (anonymous, no security — for the demo).
2. **Browse** the address space and write it to a JSON file (`nodes.json`).
3. **Subscribe** to the demo variables and print live value changes.

It pairs with the [.NET sample server](https://github.com/atec-2000/opcua-dotnet-server),
but works against any OPC UA server — the variables it subscribes to are
**discovered from the browse**, not hard-coded.

## Requirements

- [Node.js 18+](https://nodejs.org)
- An OPC UA server to connect to (e.g. the [.NET sample server](https://github.com/atec-2000/opcua-dotnet-server),
  running on `opc.tcp://127.0.0.1:4840/atec2000/sample/`)

## Install & run

```bash
pnpm install
pnpm start
```

Or point it at a different server:

```bash
node client.js opc.tcp://192.168.1.50:4840/
```

### Environment overrides

| Variable         | Default                                    | Meaning                          |
| ---------------- | ------------------------------------------ | -------------------------------- |
| `OPCUA_ENDPOINT` | `opc.tcp://127.0.0.1:4840/atec2000/sample/`| Server endpoint URL              |
| `BROWSE_DEPTH`   | `2`                                        | How deep to browse for the JSON  |
| `NODES_FILE`     | `nodes.json`                               | Output file for the browse       |

## What you'll see

```
Connecting to opc.tcp://127.0.0.1:4840/atec2000/sample/ ...
Session created.

Browsing address space (depth 2) ...
Wrote nodes.json (74 variables discovered).

Subscription started (id=...). Monitoring 3 variable(s). Press Ctrl+C to stop.

RandomDouble   = 49.222    @ 2026-06-27T22:08:07.649Z
RandomInt      = 320       @ 2026-06-27T22:08:07.649Z
RandomBool     = true      @ 2026-06-27T22:08:09.650Z
...
```

> `RandomBool` updates less often than the others — that's expected. OPC UA
> subscriptions report **by exception** (only when a value actually changes), and
> a boolean changes state less frequently than a random double.

## The browse artifact (`nodes.json`)

Before subscribing, the client walks the server's hierarchical references and
saves a tree of `{ nodeId, browseName, nodeClass, children }`. The demo
variables appear right under `Objects/DemoSignals`:

```json
{
  "nodeId": "ns=2;s=DemoSignals",
  "browseName": "2:DemoSignals",
  "nodeClass": "Object",
  "children": [
    { "nodeId": "ns=2;s=RandomDouble", "browseName": "2:RandomDouble", "nodeClass": "Variable", "children": [] },
    { "nodeId": "ns=2;s=RandomInt",    "browseName": "2:RandomInt",    "nodeClass": "Variable", "children": [] },
    { "nodeId": "ns=2;s=RandomBool",   "browseName": "2:RandomBool",   "nodeClass": "Variable", "children": [] }
  ]
}
```

A sample `nodes.json` is committed in this folder so you can see the shape without
running anything.

## How it works

| Step         | `node-opcua` API used                                        |
| ------------ | ------------------------------------------------------------ |
| Connect      | `OPCUAClient.create()`, `client.connect()`                   |
| Session      | `client.createSession()` (anonymous)                         |
| Browse       | `session.browse()` over `HierarchicalReferences` (recursive) |
| Subscribe    | `session.createSubscription2()`                              |
| Monitor      | `subscription.monitor()` + `item.on("changed", ...)`         |

## License

MIT — see [LICENSE](LICENSE).
