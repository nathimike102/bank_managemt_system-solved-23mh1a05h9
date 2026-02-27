import { v4 as uuidv4 } from 'uuid';
import Decimal from 'decimal.js';
import {
  AnyDomainEvent,
  AccountCreatedEvent,
  MoneyDepositedEvent,
  MoneyWithdrawnEvent,
  AccountClosedEvent,
} from './events.js';

export type AccountStatus = 'OPEN' | 'CLOSED';

export interface BankAccountState {
  accountId: string;
  ownerName: string;
  balance: any;
  currency: string;
  status: AccountStatus;
  version: number;
  uncommittedEvents: AnyDomainEvent[];
  processedTransactionIds: Set<string>;
}

export class BankAccount {
  private state: BankAccountState;

  constructor(accountId: string) {
    this.state = {
      accountId,
      ownerName: '',
      balance: new Decimal(0),
      currency: 'USD',
      status: 'OPEN',
      version: 0,
      uncommittedEvents: [],
      processedTransactionIds: new Set(),
    };
  }

  // Command Handlers

  createAccount(ownerName: string, initialBalance: number, currency: string): void {
    if (this.state.version > 0) {
      throw new Error('Account already exists');
    }

    const event: AccountCreatedEvent = {
      eventId: uuidv4(),
      aggregateId: this.state.accountId,
      aggregateType: 'BankAccount',
      eventType: 'AccountCreated',
      eventNumber: 1,
      timestamp: new Date(),
      version: 1,
      data: {
        accountId: this.state.accountId,
        ownerName,
        initialBalance,
        currency,
      },
    };

    this.applyEvent(event);
    this.state.uncommittedEvents.push(event);
  }

  depositMoney(amount: number, transactionId: string, description: string): void {
    if (this.state.version === 0) {
      throw new Error('Account does not exist');
    }

    if (this.state.status === 'CLOSED') {
      throw new Error('Cannot deposit into a closed account');
    }

    if (amount <= 0) {
      throw new Error('Amount must be positive');
    }

    // Idempotency check
    if (this.state.processedTransactionIds.has(transactionId)) {
      throw new Error('Transaction already processed');
    }

    const event: MoneyDepositedEvent = {
      eventId: uuidv4(),
      aggregateId: this.state.accountId,
      aggregateType: 'BankAccount',
      eventType: 'MoneyDeposited',
      eventNumber: this.state.version + this.state.uncommittedEvents.length + 1,
      timestamp: new Date(),
      version: 1,
      data: {
        accountId: this.state.accountId,
        amount,
        transactionId,
        description,
      },
    };

    this.applyEvent(event);
    this.state.uncommittedEvents.push(event);
  }

  withdrawMoney(amount: number, transactionId: string, description: string): void {
    if (this.state.version === 0) {
      throw new Error('Account does not exist');
    }

    if (this.state.status === 'CLOSED') {
      throw new Error('Cannot withdraw from a closed account');
    }

    if (amount <= 0) {
      throw new Error('Amount must be positive');
    }

    // Idempotency check
    if (this.state.processedTransactionIds.has(transactionId)) {
      throw new Error('Transaction already processed');
    }

    const newBalance = this.state.balance.minus(new Decimal(amount));
    if (newBalance.isNegative()) {
      throw new Error('Insufficient funds');
    }

    const event: MoneyWithdrawnEvent = {
      eventId: uuidv4(),
      aggregateId: this.state.accountId,
      aggregateType: 'BankAccount',
      eventType: 'MoneyWithdrawn',
      eventNumber: this.state.version + this.state.uncommittedEvents.length + 1,
      timestamp: new Date(),
      version: 1,
      data: {
        accountId: this.state.accountId,
        amount,
        transactionId,
        description,
      },
    };

    this.applyEvent(event);
    this.state.uncommittedEvents.push(event);
  }

  closeAccount(reason: string): void {
    if (this.state.version === 0) {
      throw new Error('Account does not exist');
    }

    if (this.state.status === 'CLOSED') {
      throw new Error('Account is already closed');
    }

    if (!this.state.balance.isZero()) {
      throw new Error('Cannot close account with non-zero balance');
    }

    const event: AccountClosedEvent = {
      eventId: uuidv4(),
      aggregateId: this.state.accountId,
      aggregateType: 'BankAccount',
      eventType: 'AccountClosed',
      eventNumber: this.state.version + this.state.uncommittedEvents.length + 1,
      timestamp: new Date(),
      version: 1,
      data: {
        accountId: this.state.accountId,
        reason,
      },
    };

    this.applyEvent(event);
    this.state.uncommittedEvents.push(event);
  }

  // Event Handlers

  private applyEvent(event: AnyDomainEvent): void {
    switch (event.eventType) {
      case 'AccountCreated':
        this.state.ownerName = event.data.ownerName;
        this.state.balance = new Decimal(event.data.initialBalance);
        this.state.currency = event.data.currency;
        this.state.status = 'OPEN';
        this.state.version++;
        break;

      case 'MoneyDeposited':
        this.state.balance = this.state.balance.plus(new Decimal(event.data.amount));
        this.state.processedTransactionIds.add(event.data.transactionId);
        this.state.version++;
        break;

      case 'MoneyWithdrawn':
        this.state.balance = this.state.balance.minus(new Decimal(event.data.amount));
        this.state.processedTransactionIds.add(event.data.transactionId);
        this.state.version++;
        break;

      case 'AccountClosed':
        this.state.status = 'CLOSED';
        this.state.version++;
        break;
    }
  }

  // Load from events
  loadFromEvents(events: AnyDomainEvent[]): void {
    let lastEventNumber = 0;
    for (const event of events) {
      this.applyEvent(event);
      lastEventNumber = event.eventNumber;
    }
    this.state.version = lastEventNumber;
  }

  // Load from snapshot
  loadFromSnapshot(snapshotData: any, lastEventNumber: number): void {
    this.state.accountId = snapshotData.accountId;
    this.state.ownerName = snapshotData.ownerName;
    this.state.balance = new Decimal(snapshotData.balance);
    this.state.currency = snapshotData.currency;
    this.state.status = snapshotData.status;
    this.state.version = lastEventNumber;
    this.state.processedTransactionIds = new Set(snapshotData.processedTransactionIds || []);
  }

  // Getters
  getId(): string {
    return this.state.accountId;
  }

  getState(): BankAccountState {
    return { ...this.state };
  }

  getBalance(): any {
    return this.state.balance;
  }

  getStatus(): AccountStatus {
    return this.state.status;
  }

  getVersion(): number {
    return this.state.version;
  }

  getOwnerName(): string {
    return this.state.ownerName;
  }

  getCurrency(): string {
    return this.state.currency;
  }

  getUncommittedEvents(): AnyDomainEvent[] {
    return [...this.state.uncommittedEvents];
  }

  clearUncommittedEvents(): void {
    this.state.uncommittedEvents = [];
  }

  getSnapshotData(): any {
    return {
      accountId: this.state.accountId,
      ownerName: this.state.ownerName,
      balance: this.state.balance.toString(),
      currency: this.state.currency,
      status: this.state.status,
      processedTransactionIds: Array.from(this.state.processedTransactionIds),
    };
  }
}
