import { BankAccount } from '../domain/aggregate.js';
import { EventStore } from './event-store.js';

const SNAPSHOT_INTERVAL = 50; // Create snapshot after every 50 events

export class BankAccountRepository {
  constructor(private eventStore: EventStore) {}

  async load(accountId: string): Promise<BankAccount> {
    const account = new BankAccount(accountId);

    // Try to load from snapshot first
    const snapshot = await this.eventStore.getLatestSnapshot(accountId);

    if (snapshot) {
      // Load from snapshot
      account.loadFromSnapshot(snapshot.snapshot_data, snapshot.last_event_number);

      // Load remaining events after snapshot
      const eventsAfterSnapshot = await this.eventStore.getEventsBetween(
        accountId,
        snapshot.last_event_number,
        Number.MAX_SAFE_INTEGER
      );

      if (eventsAfterSnapshot.length > 0) {
        account.loadFromEvents(eventsAfterSnapshot);
      }
    } else {
      // Load all events
      const events = await this.eventStore.getEventsByAggregateId(accountId);
      if (events.length > 0) {
        account.loadFromEvents(events);
      }
    }

    return account;
  }

  async save(account: BankAccount): Promise<void> {
    const uncommittedEvents = account.getUncommittedEvents();

    if (uncommittedEvents.length === 0) {
      return;
    }

    // Save events to event store
    await this.eventStore.saveEvents(uncommittedEvents);

    // Check if we need to create a snapshot
    const state = account.getState();
    if (state.version % SNAPSHOT_INTERVAL === 0) {
      await this.eventStore.saveSnapshot(
        account.getId(),
        account.getSnapshotData(),
        state.version
      );
    }

    // Clear uncommitted events
    account.clearUncommittedEvents();
  }
}
