import 'dotenv/config';
import { mkdir, open, rename, rm, type FileHandle } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Pool, type PoolClient } from 'pg';
import { formatUnits } from 'viem';
import { loadConfig } from './config/index.js';

type StakeRow = {
  block_number: string;
  block_timestamp: string | null;
  wallet: string;
  node_id: string;
  amount_raw: string;
  transaction_hash: string;
  log_index: number;
};

function parseBoundary(value: string | undefined, end: boolean) {
  if (value === undefined) return undefined;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const timestamp = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value);
  const day = value.slice(0, 10);
  const midnight = Date.parse(`${day}T00:00:00Z`);
  if ((!dateOnly && !timestamp) || !Number.isFinite(midnight) ||
      new Date(midnight).toISOString().slice(0, 10) !== day) {
    throw new Error(`Invalid time ${JSON.stringify(value)}. Use YYYY-MM-DD or an ISO timestamp with Z/offset.`);
  }
  const milliseconds = dateOnly ? midnight : Date.parse(value);
  if (!Number.isFinite(milliseconds)) throw new Error(`Invalid time ${JSON.stringify(value)}`);
  // A date-only --to includes that entire UTC day; an exact --to timestamp is exclusive.
  return milliseconds / 1000 + (dateOnly && end ? 86_400 : 0);
}

function csvRow(values: Array<string | number>) {
  return values.map((value) => {
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }).join(',') + '\r\n';
}

async function main() {
  const { values } = parseArgs({
    options: { from: { type: 'string' }, to: { type: 'string' }, help: { type: 'boolean' } },
    allowPositionals: false
  });
  if (values.help) {
    console.log(`Usage: npm run staking:handle-pre-stake-report -- [--from TIME] [--to TIME]

Exports Stake events marked is_handle_pre_stake=true, one event per CSV row.
Time filters use on-chain block_timestamp, with UTC dates by default.
--from is inclusive. A date-only --to includes the whole UTC day.
An ISO --to timestamp is exclusive. ISO timestamps must include Z or an offset.
Omit both filters to export all recorded handlePreStake events.

Examples:
  --from 2026-11-01 --to 2026-11-30
  --from 2026-11-01T00:00:00+08:00 --to 2026-12-01T00:00:00+08:00

Environment:
  HANDLE_PRE_STAKE_REPORT_OUTPUT_DIR  Output directory (default: parent of current directory)
  HANDLE_PRE_STAKE_REPORT_PAGE_SIZE   Rows per database fetch (default: 1000, max: 10000)
Uses the project's .env configuration and the configured DGAIStaking contract.`);
    return;
  }

  const from = parseBoundary(values.from, false);
  const to = parseBoundary(values.to, true);
  if (from !== undefined && to !== undefined && from >= to) {
    throw new Error('--from must be earlier than the exclusive end of --to');
  }
  const pageSize = Number(process.env.HANDLE_PRE_STAKE_REPORT_PAGE_SIZE ?? '1000');
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 10_000) {
    throw new Error('HANDLE_PRE_STAKE_REPORT_PAGE_SIZE must be an integer between 1 and 10000');
  }
  const config = loadConfig();
  const stakingContract = config.contracts.find((contract) => contract.name === 'DGAIStaking');
  if (!stakingContract) throw new Error('DGAIStaking contract configuration is missing');

  const parameters: Array<string | number> = [stakingContract.address.toLowerCase()];
  const filters = ['lower(contract_address) = $1', 'is_handle_pre_stake = true'];
  if (from !== undefined) {
    parameters.push(from);
    filters.push(`block_timestamp >= $${parameters.length}::numeric`);
  }
  if (to !== undefined) {
    parameters.push(to);
    filters.push(`block_timestamp < $${parameters.length}::numeric`);
  }
  const where = filters.join(' and ');
  const pool = new Pool({ connectionString: config.databaseUrl });
  let client: PoolClient | undefined;
  let transactionOpen = false;
  let temporaryPath: string | undefined;
  let file: FileHandle | undefined;

  try {
    client = await pool.connect();
    // A fixed database view keeps counts and cursor pages consistent while the crawler writes.
    await client.query('begin isolation level repeatable read read only');
    transactionOpen = true;
    const missing = await client.query<{ count: string }>(
      `select count(*)::text as count from dgai_staking_stake_events
       where lower(contract_address) = $1 and is_handle_pre_stake = true and block_timestamp is null`,
      [parameters[0]]
    );
    if (missing.rows[0].count !== '0') {
      console.warn(
        `WARNING: ${missing.rows[0].count} marked events have no block_timestamp. ` +
        (from !== undefined || to !== undefined
          ? 'Time-filtered exports exclude these events because their on-chain time is unknown.'
          : 'They will be exported with empty time fields.')
      );
    }
    const result = await client.query<{
      event_count: string;
      amount_raw: string;
      first_block: string | null;
      last_block: string | null;
    }>(
      `select count(*)::text as event_count,
              coalesce(sum(amount), 0)::text as amount_raw,
              min(block_number)::text as first_block, max(block_number)::text as last_block
       from dgai_staking_stake_events where ${where}`,
      parameters
    );
    const summary = result.rows[0];
    console.log(`Contract: ${stakingContract.address}`);
    console.log(`Chain time range: [${from === undefined ? 'unbounded' : new Date(from * 1000).toISOString()}, ` +
      `${to === undefined ? 'unbounded' : new Date(to * 1000).toISOString()})`);
    console.log(`Matched ${summary.event_count} events; ` +
      `total amount=${formatUnits(BigInt(summary.amount_raw), 18)} DGAI; ` +
      `blocks=${summary.first_block ?? 'none'}..${summary.last_block ?? 'none'}`);

    await client.query(
      `declare handle_pre_stake_report_cursor no scroll cursor for
       select block_number::text, block_timestamp::text, lower(staker) as wallet,
              node_id::text, amount::text as amount_raw,
              transaction_hash, log_index
       from dgai_staking_stake_events where ${where}
       order by dgai_staking_stake_events.block_number, log_index, transaction_hash`,
      parameters
    );
    const outputDirectory = resolve(process.env.HANDLE_PRE_STAKE_REPORT_OUTPUT_DIR ?? resolve(process.cwd(), '..'));
    await mkdir(outputDirectory, { recursive: true });
    const outputPath = resolve(outputDirectory, `handle-pre-stake-report-${Date.now()}-${randomUUID()}.csv`);
    temporaryPath = `${outputPath}.tmp`;
    file = await open(temporaryPath, 'wx', 0o600);
    // UTF-8 BOM allows spreadsheet applications to identify the CSV encoding.
    await file.writeFile('\uFEFF' + csvRow([
      'transaction_hash', 'block_timestamp', 'amount', 'block_number', 'block_time_utc',
      'wallet', 'node_id', 'log_index'
    ]));

    let exported = 0n;
    let exportedAmount = 0n;
    while (true) {
      const page = await client.query<StakeRow>(`fetch forward ${pageSize} from handle_pre_stake_report_cursor`);
      if (page.rows.length === 0) break;
      const lines: string[] = [];
      for (const row of page.rows) {
        const amount = BigInt(row.amount_raw);
        const time = row.block_timestamp === null ? '' : new Date(Number(row.block_timestamp) * 1000).toISOString();
        lines.push(csvRow([
          row.transaction_hash, row.block_timestamp ?? '', formatUnits(amount, 18), row.block_number,
          time, row.wallet, row.node_id, row.log_index
        ]));
        exported++;
        exportedAmount += amount;
      }
      await file.writeFile(lines.join(''));
      console.log(`Exported ${exported}/${summary.event_count} events`);
    }
    if (exported !== BigInt(summary.event_count) || exportedAmount !== BigInt(summary.amount_raw)) {
      throw new Error('Exported row count or total amount does not match the database summary');
    }
    await client.query('close handle_pre_stake_report_cursor');
    await client.query('commit');
    transactionOpen = false;
    await file.close();
    file = undefined;
    await rename(temporaryPath, outputPath);
    temporaryPath = undefined;
    console.log(`CSV file: ${outputPath}`);
  } finally {
    if (file) await file.close().catch((error) => console.error('Could not close report file:', error));
    if (temporaryPath) await rm(temporaryPath, { force: true })
      .catch((error) => console.error('Could not remove incomplete report:', error));
    if (transactionOpen) await client?.query('rollback')
      .catch((error) => console.error('Could not roll back report transaction:', error));
    client?.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('handlePreStake report failed:', error);
  process.exitCode = 1;
});
