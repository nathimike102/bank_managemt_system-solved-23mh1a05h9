import express, { Request, Response, NextFunction } from 'express';
import { CommandHandler, CreateAccountCommand, DepositMoneyCommand, WithdrawMoneyCommand, CloseAccountCommand } from '../application/commands.js';
import { QueryHandler } from '../application/queries.js';
import { BankAccountRepository } from '../infrastructure/repository.js';
import { Projector } from '../infrastructure/projector.js';

export function createRouter(commandHandler: CommandHandler, queryHandler: QueryHandler, projector: Projector): express.Router {
  const router = express.Router();

  // Error handling middleware
  const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) => 
    (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);

  // Health check
  router.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  // Commands

  // Create Account
  router.post('/accounts', asyncHandler(async (req: Request, res: Response) => {
    const { accountId, ownerName, initialBalance, currency } = req.body;

    if (!accountId || !ownerName || initialBalance === undefined || !currency) {
      res.status(400).json({ error: 'Missing required fields' });
      return;
    }

    if (typeof initialBalance !== 'number' || initialBalance < 0) {
      res.status(400).json({ error: 'Initial balance must be a non-negative number' });
      return;
    }

    try {
      const command = new CreateAccountCommand(accountId, ownerName, initialBalance, currency);
      await commandHandler.handleCreateAccount(command);
      res.status(202).json({ message: 'Account creation initiated' });
    } catch (error: any) {
      if (error.message.includes('already exists')) {
        res.status(409).json({ error: error.message });
      } else {
        res.status(400).json({ error: error.message });
      }
    }
  }));

  // Deposit Money
  router.post('/accounts/:accountId/deposit', asyncHandler(async (req: Request, res: Response) => {
    const { accountId } = req.params;
    const { amount, description, transactionId } = req.body;

    if (!amount || !transactionId) {
      res.status(400).json({ error: 'Missing required fields' });
      return;
    }

    if (typeof amount !== 'number' || amount <= 0) {
      res.status(400).json({ error: 'Amount must be a positive number' });
      return;
    }

    // Check if account exists
    const account = await queryHandler.getAccount(accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    try {
      const command = new DepositMoneyCommand(accountId, amount, transactionId, description || '');
      await commandHandler.handleDepositMoney(command);
      res.status(202).json({ message: 'Deposit initiated' });
    } catch (error: any) {
      if (error.message.includes('closed')) {
        res.status(409).json({ error: error.message });
      } else {
        res.status(400).json({ error: error.message });
      }
    }
  }));

  // Withdraw Money
  router.post('/accounts/:accountId/withdraw', asyncHandler(async (req: Request, res: Response) => {
    const { accountId } = req.params;
    const { amount, description, transactionId } = req.body;

    if (!amount || !transactionId) {
      res.status(400).json({ error: 'Missing required fields' });
      return;
    }

    if (typeof amount !== 'number' || amount <= 0) {
      res.status(400).json({ error: 'Amount must be a positive number' });
      return;
    }

    // Check if account exists
    const account = await queryHandler.getAccount(accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    try {
      const command = new WithdrawMoneyCommand(accountId, amount, transactionId, description || '');
      await commandHandler.handleWithdrawMoney(command);
      res.status(202).json({ message: 'Withdrawal initiated' });
    } catch (error: any) {
      if (error.message.includes('Insufficient') || error.message.includes('closed')) {
        res.status(409).json({ error: error.message });
      } else {
        res.status(400).json({ error: error.message });
      }
    }
  }));

  // Close Account
  router.post('/accounts/:accountId/close', asyncHandler(async (req: Request, res: Response) => {
    const { accountId } = req.params;
    const { reason } = req.body;

    if (!reason) {
      res.status(400).json({ error: 'Reason is required' });
      return;
    }

    // Check if account exists
    const account = await queryHandler.getAccount(accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    try {
      const command = new CloseAccountCommand(accountId, reason);
      await commandHandler.handleCloseAccount(command);
      res.status(202).json({ message: 'Account closure initiated' });
    } catch (error: any) {
      if (error.message.includes('non-zero balance') || error.message.includes('already closed')) {
        res.status(409).json({ error: error.message });
      } else {
        res.status(400).json({ error: error.message });
      }
    }
  }));

  // Queries

  // Get Account
  router.get('/accounts/:accountId', asyncHandler(async (req: Request, res: Response) => {
    const { accountId } = req.params;
    const account = await queryHandler.getAccount(accountId);

    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    res.json(account);
  }));

  // Get Account Events
  router.get('/accounts/:accountId/events', asyncHandler(async (req: Request, res: Response) => {
    const { accountId } = req.params;
    const events = await queryHandler.getAccountEvents(accountId);

    if (events.length === 0) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    res.json(events);
  }));

  // Get Balance at Time
  router.get('/accounts/:accountId/balance-at/:timestamp', asyncHandler(async (req: Request, res: Response) => {
    const { accountId, timestamp } = req.params;
    const decodedTimestamp = decodeURIComponent(timestamp);

    try {
      const timestampDate = new Date(decodedTimestamp);
      if (isNaN(timestampDate.getTime())) {
        res.status(400).json({ error: 'Invalid timestamp format' });
        return;
      }

      const balance = await queryHandler.getBalanceAtTime(accountId, timestampDate);
      res.json({
        accountId,
        balanceAt: balance,
        timestamp: decodedTimestamp,
      });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }));

  // Get Transactions
  router.get('/accounts/:accountId/transactions', asyncHandler(async (req: Request, res: Response) => {
    const { accountId } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const pageSize = parseInt(req.query.pageSize as string) || 10;

    const result = await queryHandler.getAccountTransactions(accountId, page, pageSize);
    res.json(result);
  }));

  // Rebuild Projections
  router.post('/projections/rebuild', asyncHandler(async (req: Request, res: Response) => {
    await projector.rebuildProjections();
    res.status(202).json({ message: 'Projection rebuild initiated.' });
  }));

  // Get Projection Status
  router.get('/projections/status', asyncHandler(async (req: Request, res: Response) => {
    const status = await queryHandler.getProjectionStatus();
    res.json(status);
  }));

  return router;
}
