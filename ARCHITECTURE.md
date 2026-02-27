# Architecture Document

## Event Sourcing Pattern

### Overview
Event Sourcing is an architectural pattern that maintains all changes to application state as a sequence of immutable events rather than storing just the current state.

### Benefits
- Complete audit trail of all state changes
- Ability to reconstruct state at any point in time
- Foundation for complex systems with strong consistency requirements
- Natural fit for financial systems requiring compliance and auditing

### Implementation
- All state changes are recorded as events in the `events` table
- Events are immutable and ordered by event_number
- Aggregate roots aggregate events into a coherent state through event replay

## CQRS Pattern

### Command Side (Write Model)
- CommandHandler processes write operations
- Commands produce domain events
- Events persist to event store
- Validation happens before event production

### Query Side (Read Model)
- QueryHandler retrieves data from projections
- Projections are denormalized for query performance
- Projections are updated synchronously after event persistence
- Multiple projection tables support different query patterns

## Core Components

### Domain Layer
- **BankAccount Aggregate**: Root aggregate for account state
- **Domain Events**: Immutable representations of state changes
- **Business Rules**: Account balance constraints, closure rules

### Infrastructure Layer
- **EventStore**: Persistence of immutable events
- **Repository**: Aggregate loading with snapshot support
- **Projector**: Building and maintaining read models
- **Database**: PostgreSQL with ACID transactions

### Application Layer
- **CommandHandler**: Orchestrates write operations
- **QueryHandler**: Serves read operations
- **Services**: Application-level logic

### API Layer
- **Routes**: Express.js HTTP endpoints
- **Middleware**: Error handling, validation, logging

## Database Design

### Write Model
- `events`: Immutable event stream
- `snapshots`: Periodically saved state

### Read Models
- `account_summaries`: Current account state
- `transaction_history`: Complete transaction log
- `projection_tracking`: Projection processing state

## Performance Optimizations

### Snapshotting
- Snapshots created every 50 events
- Reduces event replay overhead for event-rich aggregates
- Incremental loading: snapshot + delta events

### Indexing
- Index on aggregate_id for event retrieval
- Index on timestamp for time-based queries
- Unique constraint on (aggregate_id, event_number)

### Projections
- Denormalized read models for query performance
- Synchronous updates for immediate consistency
- Idempotent projection logic

## Consistency Model

- **Strong Write Consistency**: ACID transactions for event persistence
- **Eventual Read Consistency**: Synchronous projections (same transaction)
- **Idempotency**: Transaction IDs prevent duplicate processing
- **Concurrency Control**: Version fields for optimistic locks
