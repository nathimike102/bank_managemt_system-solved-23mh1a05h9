import Decimal from 'decimal.js';
import { Database } from '../infrastructure/database.js';
import { EventStore } from '../infrastructure/event-store.js';

export interface AccountSummary {
  accountId: string;
  ownerName: string;
  balance: number;
  currency: string;
  status: string;
}

export interface Transaction {
  transactionId: string;
  type: string;
  amount: number;
  description: string;
  timestamp: string;
}

export interface TransactionPage {
  currentPage: number;
  pageSize: number;
  totalPages: number;
  totalCount: number;
  items: Transaction[];
}

export class QueryHandler {
  constructor(private db: Database, private eventStore: EventStore) {}

  async getAccount(accountId: string): Promise<AccountSummary | null> {
    const result = await this.db.query(
      `SELECT account_id, owner_name, balance, currency, status
       FROM account_summaries
       WHERE account_id = $1`,
      [accountId]
    );

    if (result.rows.length === 0) {
      return null;
    }

    const row = result.rows[0];
    return {
      accountId: row.account_id,
      ownerName: row.owner_name,
      balance: parseFloat(row.balance),
      currency: row.currency,
      status: row.status,
    };
  }

  async getAccountTransactions(
    accountId: string,
    page: number = 1,
    pageSize: number = 10
  ): Promise<TransactionPage> {
    const offset = (page - 1) * pageSize;

    // Get total count
    const countResult = await this.db.query(
      `SELECT COUNT(*) as total FROM transaction_history WHERE account_id = $1`,
      [accountId]
    );
    const totalCount = parseInt(countResult.rows[0].total, 10);
    const totalPages = Math.ceil(totalCount / pageSize);

    // Get transactions
    const result = await this.db.query(
      `SELECT transaction_id, type, amount, description, timestamp
       FROM transaction_history
       WHERE account_id = $1
       ORDER BY timestamp DESC
       LIMIT $2 OFFSET $3`,
      [accountId, pageSize, offset]
    );

    const items = result.rows.map((row: any) => ({
      transactionId: row.transaction_id,
      type: row.type,
      amount: parseFloat(row.amount),
      description: row.description,
      timestamp: row.timestamp,
    }));

    return {
      currentPage: page,
      pageSize,
      totalPages,
      totalCount,
      items,
    };
  }

  async getAccountEvents(accountId: string): Promise<any[]> {
    const events = await this.eventStore.getEventsByAggregateId(accountId);
    return events.map((event) => ({
      eventId: event.eventId,
      eventType: event.eventType,
      eventNumber: event.eventNumber,
      data: event.data,
      timestamp: event.timestamp.toISOString(),
    }));
  }

  async getBalanceAtTime(accountId: string, timestamp: Date): Promise<number> {
    // Get all events up to the specified timestamp
    const result = await this.db.query(
      `SELECT event_data
       FROM events
       WHERE aggregate_id = $1 AND timestamp <= $2 AND event_type IN ('AccountCreated', 'MoneyDeposited', 'MoneyWithdrawn')
       ORDER BY event_number ASC`,
      [accountId, timestamp]
    );

    let balance = new Decimal(0);

    for (const row of result.rows) {
      const eventData = row.event_data;
      if (eventData.eventType === 'AccountCreated') {
        balance = new Decimal(eventData.initialBalance);
      } else if (eventData.eventType === 'MoneyDeposited') {
        balance = balance.plus(new Decimal(eventData.amount));
      } else if (eventData.eventType === 'MoneyWithdrawn') {
        balance = balance.minus(new Decimal(eventData.amount));
      }
    }

    return balance.toNumber();
  }

  async getProjectionStatus(): Promise<any> {
    const totalEventsResult = await this.db.query(`SELECT COUNT(*) as count FROM events`);
    const totalEvents = parseInt(totalEventsResult.rows[0].count, 10);

    // Get account summaries projection status
    const accountSummariesResult = await this.db.query(
      `SELECT MAX(event_number) as max_event_number FROM events
       WHERE event_type = 'AccountCreated'`
    );
    const accountSummariesLastEvent = accountSummariesResult.rows[0].max_event_number || 0;

    // Get transaction history projection status
    const transactionHistoryResult = await this.db.query(
      `SELECT MAX(event_number) as max_event_number FROM events
       WHERE event_type IN ('MoneyDeposited', 'MoneyWithdrawn')`
    );
    const transactionHistoryLastEvent = transactionHistoryResult.rows[0].max_event_number || 0;

    return {
      totalEventsInStore: totalEvents,
      projections: [
        {
          name: 'AccountSummaries',
          lastProcessedEventNumberGlobal: accountSummariesLastEvent,
          lag: totalEvents - accountSummariesLastEvent,
        },
        {
          name: 'TransactionHistory',
          lastProcessedEventNumberGlobal: transactionHistoryLastEvent,
          lag: totalEvents - transactionHistoryLastEvent,
        },
      ],
    };
  }
}
