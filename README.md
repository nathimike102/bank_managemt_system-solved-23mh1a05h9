# Bank Account Management System with Event Sourcing and CQRS

A comprehensive implementation of a bank account management system using Event Sourcing and Command Query Responsibility Segregation (CQRS) patterns. This system provides full audit trails, temporal queries, and maintains strong data integrity through immutable event logs.

## Architecture Overview

### Core Patterns

- **Event Sourcing**: All changes to account state are stored as immutable events in a chronological log, providing a complete audit trail and enabling time-travel queries.
- **CQRS**: The system separates the write model (commands) from the read model (queries), allowing independent optimization of each side.
- **Domain-Driven Design**: Clean separation between domain logic, application services, and infrastructure.

### Project Structure

```
src/
├── api/                    # HTTP API endpoints
│   └── routes.ts          # Express routes for commands and queries
├── application/           # Application layer
│   ├── commands.ts        # Command handlers
│   └── queries.ts         # Query handlers
├── domain/               # Domain layer
│   ├── aggregate.ts       # BankAccount aggregate root
│   └── events.ts          # Domain events
├── infrastructure/       # Infrastructure layer
│   ├── database.ts        # Database connection pool
│   ├── event-store.ts     # Event store implementation
│   ├── projector.ts       # Projection engine
│   └── repository.ts      # Repository pattern
└── index.ts              # Application entry point

seeds/
└── 01-init-schema.sql    # Database schema initialization
```

## Docker Setup

### Quick Start

```bash
# Copy environment template
cp .env.example .env

# Start all services
docker-compose up --build

# The API will be available at http://localhost:8080
```

The docker-compose configuration includes:

- **app**: Node.js application running on port 8080
- **db**: PostgreSQL 15 database on port 5432

Both services have health checks configured to ensure proper startup order.

## Database Schema

### Tables

#### events

The immutable event store containing all state-changing events.

```sql
- event_id (UUID, PRIMARY KEY)
- aggregate_id (VARCHAR, NOT NULL)
- aggregate_type (VARCHAR, NOT NULL) - e.g., 'BankAccount'
- event_type (VARCHAR, NOT NULL) - e.g., 'AccountCreated'
- event_data (JSONB, NOT NULL)
- event_number (INTEGER, NOT NULL)
- timestamp (TIMESTAMP WITH TIME ZONE, NOT NULL)
- version (INTEGER, NOT NULL)
- UNIQUE(aggregate_id, event_number)
```

#### snapshots

Periodic snapshots of account state to optimize loading.

```sql
- snapshot_id (UUID, PRIMARY KEY)
- aggregate_id (VARCHAR, NOT NULL, UNIQUE)
- snapshot_data (JSONB, NOT NULL)
- last_event_number (INTEGER, NOT NULL)
- created_at (TIMESTAMP, NOT NULL)
```

#### account_summaries

Read model projection: current account state for fast queries.

```sql
- account_id (VARCHAR, PRIMARY KEY)
- owner_name (VARCHAR, NOT NULL)
- balance (DECIMAL(19,4), NOT NULL)
- currency (VARCHAR(3), NOT NULL)
- status (VARCHAR(50), NOT NULL) - OPEN or CLOSED
- version (BIGINT, NOT NULL) - for optimistic concurrency
```

#### transaction_history

Read model projection: transaction log for auditing.

```sql
- transaction_id (VARCHAR, PRIMARY KEY)
- account_id (VARCHAR, NOT NULL)
- type (VARCHAR(50), NOT NULL) - DEPOSIT or WITHDRAWAL
- amount (DECIMAL(19,4), NOT NULL)
- description (TEXT)
- timestamp (TIMESTAMP WITH TIME ZONE, NOT NULL)
```

## API Endpoints

### Command Endpoints (Write Model)

#### Create Account

```http
POST /api/accounts

Content-Type: application/json
{
  "accountId": "acc-123",
  "ownerName": "John Doe",
  "initialBalance": 1000,
  "currency": "USD"
}

Responses:
- 202 Accepted: Account creation initiated
- 400 Bad Request: Invalid input
- 409 Conflict: Account already exists
```

#### Deposit Money

```http
POST /api/accounts/{accountId}/deposit

Content-Type: application/json
{
  "amount": 500.50,
  "description": "Salary deposit",
  "transactionId": "txn-001"
}

Responses:
- 202 Accepted: Deposit initiated
- 400 Bad Request: Invalid amount
- 404 Not Found: Account not found
- 409 Conflict: Account is closed
```

#### Withdraw Money

```http
POST /api/accounts/{accountId}/withdraw

Content-Type: application/json
{
  "amount": 250.00,
  "description": "ATM withdrawal",
  "transactionId": "txn-002"
}

Responses:
- 202 Accepted: Withdrawal initiated
- 400 Bad Request: Invalid amount
- 404 Not Found: Account not found
- 409 Conflict: Insufficient funds or account is closed
```

#### Close Account

```http
POST /api/accounts/{accountId}/close

Content-Type: application/json
{
  "reason": "Account no longer needed"
}

Responses:
- 202 Accepted: Account closure initiated
- 404 Not Found: Account not found
- 409 Conflict: Balance is not zero or already closed
```

### Query Endpoints (Read Model)

#### Get Account Details

```http
GET /api/accounts/{accountId}

Response (200 OK):
{
  "accountId": "acc-123",
  "ownerName": "John Doe",
  "balance": 1250.50,
  "currency": "USD",
  "status": "OPEN"
}
```

#### Get Account Events (Audit Trail)

```http
GET /api/accounts/{accountId}/events

Response (200 OK):
[
  {
    "eventId": "uuid-1",
    "eventType": "AccountCreated",
    "eventNumber": 1,
    "data": {
      "accountId": "acc-123",
      "ownerName": "John Doe",
      "initialBalance": 1000,
      "currency": "USD"
    },
    "timestamp": "2026-02-27T10:00:00Z"
  },
  {
    "eventId": "uuid-2",
    "eventType": "MoneyDeposited",
    "eventNumber": 2,
    "data": {
      "accountId": "acc-123",
      "amount": 500.50,
      "transactionId": "txn-001",
      "description": "Salary deposit"
    },
    "timestamp": "2026-02-27T10:05:00Z"
  }
]
```

#### Get Balance at Specific Time (Time Travel)

```http
GET /api/accounts/{accountId}/balance-at/{timestamp}

Example:
GET /api/accounts/acc-123/balance-at/2026-02-27T10:02:00Z

Response (200 OK):
{
  "accountId": "acc-123",
  "balanceAt": 1000.00,
  "timestamp": "2026-02-27T10:02:00Z"
}
```

#### Get Paginated Transaction History

```http
GET /api/accounts/{accountId}/transactions?page=1&pageSize=10

Response (200 OK):
{
  "currentPage": 1,
  "pageSize": 10,
  "totalPages": 2,
  "totalCount": 12,
  "items": [
    {
      "transactionId": "txn-001",
      "type": "DEPOSIT",
      "amount": 500.50,
      "description": "Salary deposit",
      "timestamp": "2026-02-27T10:05:00Z"
    }
  ]
}
```

### Administrative Endpoints

#### Rebuild Projections

```http
POST /api/projections/rebuild

Response (202 Accepted):
{
  "message": "Projection rebuild initiated."
}

This endpoint replays the entire event stream to rebuild all read models,
useful for recovery or testing.
```

#### Get Projection Status

```http
GET /api/projections/status

Response (200 OK):
{
  "totalEventsInStore": 150,
  "projections": [
    {
      "name": "AccountSummaries",
      "lastProcessedEventNumberGlobal": 150,
      "lag": 0
    },
    {
      "name": "TransactionHistory",
      "lastProcessedEventNumberGlobal": 150,
      "lag": 0
    }
  ]
}
```

#### Health Check

```http
GET /api/health

Response (200 OK):
{
  "status": "ok"
}
```

## Key Implementation Details

### Event Sourcing

The system stores every state change as an immutable event:

- **AccountCreated**: Initiates a new account
- **MoneyDeposited**: Records a deposit transaction
- **MoneyWithdrawn**: Records a withdrawal transaction
- **AccountClosed**: Marks account as closed

### CQRS Pattern

- **Commands** (Write Side):
  - Loaded through command endpoints
  - Validated against business rules
  - Produce events that modify state
  - Save events to the event store

- **Queries** (Read Side):
  - Query dedicated read models (projections)
  - Never modify data
  - Fast and optimized for specific query patterns

### Event Replay

When loading an account aggregate:

1. Check for the latest snapshot
2. If found, load snapshot state
3. Replay events after the snapshot to get current state
4. This approach optimizes load times for accounts with many events

### Snapshotting Strategy

- Snapshots are created every 50 events per account
- Reduces the need to replay long event streams
- Stored separately from events for quick access

### Idempotency

- Transaction IDs prevent duplicate processing
- Multiple commands with the same transaction ID are safely ignored
- Safe for distributed systems and retry scenarios

### Consistency

- Synchronous projections ensure read models are updated immediately
- Optimistic concurrency control via version fields
- ACID transactions ensure event atomicity

## Environment Variables

```
API_PORT=8080
DATABASE_URL=postgresql://bankuser:bankpass@db:5432/bank_db
DB_USER=bankuser
DB_PASSWORD=bankpass
DB_NAME=bank_db
NODE_ENV=development
```

## Development

### Local Development

```bash
# Install dependencies
npm install

# Run with tsx (TypeScript execution)
npm run dev

# Type checking
npm run type-check

# Linting
npm run lint
```

### Building

```bash
# Compile TypeScript
npm run build
```

## Testing

The system is designed to be tested through:

1. Manual API testing using the provided endpoints
2. Integration testing against the Docker-composed database
3. Event stream validation through the audit endpoints

## Performance Considerations

- **Horizontal Scaling**: Commands and queries can be scaled independently
- **Event Indexing**: Events are indexed by aggregate_id for fast retrieval
- **Projection Caching**: Read models are denormalized for query performance
- **Snapshot Optimization**: Avoids replaying entire event streams
- **Connection Pooling**: PostgreSQL connection pooling for efficient resource usage

## Future Enhancements

- **Message Bus Integration**: Async projections using RabbitMQ/Kafka
- **Event Versioning**: Upcasters to handle event schema evolution
- **Event Compaction**: Archive old events while keeping snapshots
- **Distributed Tracing**: OpenTelemetry integration
- **Metrics**: Prometheus metrics for monitoring
- **WebSocket Support**: Real-time event subscriptions

## License

MIT
