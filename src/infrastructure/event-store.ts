import { PoolClient } from 'pg';
import { AnyDomainEvent } from '../domain/events.js';
import { Database } from './database.js';

export interface StoredEvent {
  event_id: string;
  aggregate_id: string;
  aggregate_type: string;
  event_type: string;
  event_data: Record<string, any>;
  event_number: number;
  timestamp: string;
  version: number;
}

export interface StoredSnapshot {
  snapshot_id: string;
  aggregate_id: string;
  snapshot_data: Record<string, any>;
  last_event_number: number;
  created_at: string;
}

export class EventStore {
  constructor(private db: Database) {}

  async saveEvents(events: AnyDomainEvent[]): Promise<void> {
    return this.db.transaction(async (client) => {
      for (const event of events) {
        await client.query(
          `INSERT INTO events (event_id, aggregate_id, aggregate_type, event_type, event_data, event_number, timestamp, version)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            event.eventId,
            event.aggregateId,
            event.aggregateType,
            event.eventType,
            JSON.stringify(event.data),
            event.eventNumber,
            event.timestamp,
            event.version,
          ]
        );
      }
    });
  }

  async getEventsByAggregateId(aggregateId: string): Promise<AnyDomainEvent[]> {
    const result = await this.db.query(
      `SELECT event_id, aggregate_id, aggregate_type, event_type, event_data, event_number, timestamp, version
       FROM events
       WHERE aggregate_id = $1
       ORDER BY event_number ASC`,
      [aggregateId]
    );

    return result.rows.map((row: StoredEvent) => ({
      eventId: row.event_id,
      aggregateId: row.aggregate_id,
      aggregateType: row.aggregate_type,
      eventType: row.event_type,
      eventData: row.event_data,
      eventNumber: row.event_number,
      timestamp: new Date(row.timestamp),
      version: row.version,
      data: row.event_data,
    })) as AnyDomainEvent[];
  }

  async getEventsSince(eventNumber: number): Promise<AnyDomainEvent[]> {
    const result = await this.db.query(
      `SELECT event_id, aggregate_id, aggregate_type, event_type, event_data, event_number, timestamp, version
       FROM events
       WHERE event_number > $1
       ORDER BY event_number ASC`,
      [eventNumber]
    );

    return result.rows.map((row: StoredEvent) => ({
      eventId: row.event_id,
      aggregateId: row.aggregate_id,
      aggregateType: row.aggregate_type,
      eventType: row.event_type,
      eventData: row.event_data,
      eventNumber: row.event_number,
      timestamp: new Date(row.timestamp),
      version: row.version,
      data: row.event_data,
    })) as AnyDomainEvent[];
  }

  async getAllEvents(): Promise<AnyDomainEvent[]> {
    const result = await this.db.query(
      `SELECT event_id, aggregate_id, aggregate_type, event_type, event_data, event_number, timestamp, version
       FROM events
       ORDER BY event_number ASC`
    );

    return result.rows.map((row: StoredEvent) => ({
      eventId: row.event_id,
      aggregateId: row.aggregate_id,
      aggregateType: row.aggregate_type,
      eventType: row.event_type,
      eventData: row.event_data,
      eventNumber: row.event_number,
      timestamp: new Date(row.timestamp),
      version: row.version,
      data: row.event_data,
    })) as AnyDomainEvent[];
  }

  async getTotalEventCount(): Promise<number> {
    const result = await this.db.query(
      `SELECT COUNT(*) as count FROM events`
    );
    return parseInt(result.rows[0].count, 10);
  }

  async saveSnapshot(aggregateId: string, snapshotData: any, lastEventNumber: number): Promise<void> {
    await this.db.query(
      `INSERT INTO snapshots (aggregate_id, snapshot_data, last_event_number)
       VALUES ($1, $2, $3)
       ON CONFLICT (aggregate_id) DO UPDATE
       SET snapshot_data = $2, last_event_number = $3, created_at = NOW()`,
      [aggregateId, JSON.stringify(snapshotData), lastEventNumber]
    );
  }

  async getLatestSnapshot(aggregateId: string): Promise<StoredSnapshot | null> {
    const result = await this.db.query(
      `SELECT snapshot_id, aggregate_id, snapshot_data, last_event_number, created_at
       FROM snapshots
       WHERE aggregate_id = $1`,
      [aggregateId]
    );

    if (result.rows.length === 0) {
      return null;
    }

    return result.rows[0] as StoredSnapshot;
  }

  async getEventsBetween(aggregateId: string, fromEventNumber: number, toEventNumber: number): Promise<AnyDomainEvent[]> {
    const result = await this.db.query(
      `SELECT event_id, aggregate_id, aggregate_type, event_type, event_data, event_number, timestamp, version
       FROM events
       WHERE aggregate_id = $1 AND event_number > $2 AND event_number <= $3
       ORDER BY event_number ASC`,
      [aggregateId, fromEventNumber, toEventNumber]
    );

    return result.rows.map((row: StoredEvent) => ({
      eventId: row.event_id,
      aggregateId: row.aggregate_id,
      aggregateType: row.aggregate_type,
      eventType: row.event_type,
      eventData: row.event_data,
      eventNumber: row.event_number,
      timestamp: new Date(row.timestamp),
      version: row.version,
      data: row.event_data,
    })) as AnyDomainEvent[];
  }
}
