# RideMate AI architecture

## Deployment and scaling plan

The local hackathon build uses one Express process and SQLite for account, ride and booking transactions. Redis and MongoDB adapters can be enabled with their connection strings. The diagram describes a proposed production deployment.

```mermaid
flowchart LR
    Client["Expo web, Android and iOS"] --> Edge["CDN and regional API gateway"]
    Edge --> A["Primary region BFF replicas"]
    Edge -. "Regional failover" .-> B["Warm standby BFF replicas"]
    A --> P["PostgreSQL primary · transactional bookings"]
    B --> R["Regional PostgreSQL replica"]
    P --> R
    A --> C["Redis · route cache and booking stream"]
    P --> W["CDC worker · acknowledge committed changes"]
    W --> C
    C --> N["Notification and alert consumers"]
    A --> M["MongoDB · expiring GPS documents"]
    A --> O["Metrics, structured logs and alert rules"]
    W --> O
```

Scale the stateless BFF on request latency and CPU. Scale stream consumers on pending-message age. Cache offer discovery briefly and validate seat inventory in the database when accepting a booking. Rate-limit sign-in and location writes. When queues fill, shed recommendation and listing traffic before booking and safety traffic. Deduplicate stream events using their event ID.

Keep a single PostgreSQL write region so acceptance cannot oversell seats during a partition. Use a cross-region standby, failover health checks, and an explicit write-promotion procedure. Measure replication lag and publish realistic recovery targets after a failover drill.

## Legacy Java / SOAP verification plan

The transport authority integration is architectural. Verification for new listings stays pending until a trusted result arrives.

```mermaid
sequenceDiagram
    participant App as RideMate app
    participant BFF as RideMate BFF
    participant Adapter as Verification adapter
    participant SOAP as On-premise Java SOAP authority
    App->>BFF: Submit licence and vehicle registration
    BFF->>Adapter: Queue verification with request ID
    Adapter->>SOAP: Verify via private network and mutual TLS
    SOAP-->>Adapter: Validity and record reference
    Adapter-->>BFF: Normalized status and timestamp
    BFF-->>App: Show verification badge or pending status
```

Give the adapter a least-privilege service identity. Validate requests and schemas, enforce timeouts, and retry transient errors with a bounded queue. Record the status, authority reference and timestamp. Mask sensitive values in logs and keep raw authority responses out of the client. If the authority is unreachable, leave verification pending and retry asynchronously.

