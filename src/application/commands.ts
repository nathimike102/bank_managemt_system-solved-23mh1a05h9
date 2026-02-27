import { BankAccount } from '../domain/aggregate.js';
import { BankAccountRepository } from '../infrastructure/repository.js';
import { Projector } from '../infrastructure/projector.js';

export class CreateAccountCommand {
  constructor(
    public accountId: string,
    public ownerName: string,
    public initialBalance: number,
    public currency: string
  ) {}
}

export class DepositMoneyCommand {
  constructor(
    public accountId: string,
    public amount: number,
    public transactionId: string,
    public description: string
  ) {}
}

export class WithdrawMoneyCommand {
  constructor(
    public accountId: string,
    public amount: number,
    public transactionId: string,
    public description: string
  ) {}
}

export class CloseAccountCommand {
  constructor(
    public accountId: string,
    public reason: string
  ) {}
}

export class CommandHandler {
  constructor(
    private repository: BankAccountRepository,
    private projector: Projector
  ) {}

  async handleCreateAccount(command: CreateAccountCommand): Promise<void> {
    // Check if account already exists
    const existingAccount = await this.repository.load(command.accountId);
    if (existingAccount.getVersion() > 0) {
      throw new Error('Account already exists');
    }

    // Create account
    const account = new BankAccount(command.accountId);
    account.createAccount(command.ownerName, command.initialBalance, command.currency);

    // Save account
    await this.repository.save(account);

    // Project events
    const events = account.getUncommittedEvents();
    for (const event of events) {
      await this.projector.projectEvent(event);
    }
  }

  async handleDepositMoney(command: DepositMoneyCommand): Promise<void> {
    // Load account
    const account = await this.repository.load(command.accountId);

    // Execute command
    account.depositMoney(command.amount, command.transactionId, command.description);

    // Save account
    await this.repository.save(account);

    // Project events
    const events = account.getUncommittedEvents();
    for (const event of events) {
      await this.projector.projectEvent(event);
    }
  }

  async handleWithdrawMoney(command: WithdrawMoneyCommand): Promise<void> {
    // Load account
    const account = await this.repository.load(command.accountId);

    // Execute command
    account.withdrawMoney(command.amount, command.transactionId, command.description);

    // Save account
    await this.repository.save(account);

    // Project events
    const events = account.getUncommittedEvents();
    for (const event of events) {
      await this.projector.projectEvent(event);
    }
  }

  async handleCloseAccount(command: CloseAccountCommand): Promise<void> {
    // Load account
    const account = await this.repository.load(command.accountId);

    // Execute command
    account.closeAccount(command.reason);

    // Save account
    await this.repository.save(account);

    // Project events
    const events = account.getUncommittedEvents();
    for (const event of events) {
      await this.projector.projectEvent(event);
    }
  }
}
