// Domain Events
export type DomainEventType = 
  | 'AccountCreated' 
  | 'MoneyDeposited' 
  | 'MoneyWithdrawn' 
  | 'AccountClosed';

export interface DomainEvent {
  eventId: string;
  aggregateId: string;
  aggregateType: string;
  eventType: DomainEventType;
  eventNumber: number;
  timestamp: Date;
  version: number;
  data: Record<string, any>;
}

// Account Created Event
export interface AccountCreatedData {
  accountId: string;
  ownerName: string;
  initialBalance: number;
  currency: string;
}

export interface AccountCreatedEvent extends Omit<DomainEvent, 'data'> {
  eventType: 'AccountCreated';
  data: AccountCreatedData;
}

// Money Deposited Event
export interface MoneyDepositedData {
  accountId: string;
  amount: number;
  transactionId: string;
  description: string;
}

export interface MoneyDepositedEvent extends Omit<DomainEvent, 'data'> {
  eventType: 'MoneyDeposited';
  data: MoneyDepositedData;
}

// Money Withdrawn Event
export interface MoneyWithdrawnData {
  accountId: string;
  amount: number;
  transactionId: string;
  description: string;
}

export interface MoneyWithdrawnEvent extends Omit<DomainEvent, 'data'> {
  eventType: 'MoneyWithdrawn';
  data: MoneyWithdrawnData;
}

// Account Closed Event
export interface AccountClosedData {
  accountId: string;
  reason: string;
}

export interface AccountClosedEvent extends Omit<DomainEvent, 'data'> {
  eventType: 'AccountClosed';
  data: AccountClosedData;
}

// Union type of all events
export type AnyDomainEvent = 
  | AccountCreatedEvent 
  | MoneyDepositedEvent 
  | MoneyWithdrawnEvent 
  | AccountClosedEvent;
