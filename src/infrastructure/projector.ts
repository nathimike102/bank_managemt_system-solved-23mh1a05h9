import { PoolClient } from 'pg';
import { AnyDomainEvent } from '../domain/events.js';
import { Database } from './database.js';

export class Projector {
  constructor(private db: Database) {}

  async projectEvent(event: AnyDomainEvent, client?: PoolClient): Promise<void> {
    const queryClient = client || (await this.db.connect());
    try {
      switch (event.eventType) {
        case 'AccountCreated':
          await this.projectAccountCreated(event.data, queryClient);
          break;

        case 'MoneyDeposited':
          await this.projectMoneyDeposited(event.data, queryClient);
          break;

        case 'MoneyWithdrawn':
          await this.projectMoneyWithdrawn(event.data, queryClient);
          break;

        case 'AccountClosed':
          await this.projectAccountClosed(event.data, queryClient);
          break;
      }

      // Update tracking for this event
      await this.updateProjectionTracking(event.eventNumber, queryClient);
    } finally {
      if (!client) {
        queryClient.release();
      }
    }
  }

  private async projectAccountCreated(data: any, client: PoolClient): Promise<void> {
    await client.query(
      `INSERT INTO account_summaries (account_id, owner_name, balance, currency, status, version)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (account_id) DO NOTHING`,
      [
        data.accountId,
        data.ownerName,
        data.initialBalance,
        data.currency,
        'OPEN',
        1,
      ]
    );
  }

  private async projectMoneyDeposited(data: any, client: PoolClient): Promise<void> {
    // Update account summary
    await client.query(
      `UPDATE account_summaries
       SET balance = balance + $1, version = version + 1, updated_at = NOW()
       WHERE account_id = $2`,
      [data.amount, data.accountId]
    );

    // Add transaction history
    await client.query(
      `INSERT INTO transaction_history (transaction_id, account_id, type, amount, description, timestamp)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (transaction_id) DO NOTHING`,
      [
        data.transactionId,
        data.accountId,
        'DEPOSIT',
        data.amount,
        data.description,
        new Date(),
      ]
    );
  }

  private async projectMoneyWithdrawn(data: any, client: PoolClient): Promise<void> {
    // Update account summary
    await client.query(
      `UPDATE account_summaries
       SET balance = balance - $1, version = version + 1, updated_at = NOW()
       WHERE account_id = $2`,
      [data.amount, data.accountId]
    );

    // Add transaction history
    await client.query(
      `INSERT INTO transaction_history (transaction_id, account_id, type, amount, description, timestamp)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (transaction_id) DO NOTHING`,
      [
        data.transactionId,
        data.accountId,
        'WITHDRAWAL',
        data.amount,
        data.description,
        new Date(),
      ]
    );
  }

  private async projectAccountClosed(data: any, client: PoolClient): Promise<void> {
    await client.query(
      `UPDATE account_summaries
       SET status = $1, version = version + 1, updated_at = NOW()
       WHERE account_id = $2`,
      ['CLOSED', data.accountId]
    );
  }

  private async updateProjectionTracking(eventNumber: number, client: PoolClient): Promise<void> {
    // We'll track this globally, updating per-projection tracking would require refactoring
    // For now, this is a no-op since we process events synchronously
  }

  async getLastProcessedEventNumber(): Promise<number> {
    const result = await this.db.query(
      `SELECT MAX(event_number) as max_event_number FROM events`
    );
    return result.rows[0].max_event_number || 0;
  }

  async rebuildProjections(): Promise<void> {
    return this.db.transaction(async (client) => {
      // Clear projections
      await client.query('DELETE FROM transaction_history');
      await client.query('DELETE FROM account_summaries');

      // Get all events in order
      const result = await client.query(
        `SELECT event_id, aggregate_id, aggregate_type, event_type, event_data, event_number, timestamp, version
         FROM events
         ORDER BY event_number ASC`
      );

      // Replay all events
      for (const row of result.rows) {
        const event = {
          eventId: row.event_id,
          aggregateId: row.aggregate_id,
          aggregateType: row.aggregate_type,
          eventType: row.event_type,
          eventNumber: row.event_number,
          timestamp: new Date(row.timestamp),
          version: row.version,
          data: row.event_data,
        } as AnyDomainEvent;

        // Project the event
        await this.projectEvent(event, client);
      }
    });
  }
}
