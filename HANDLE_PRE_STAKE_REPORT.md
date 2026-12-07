# handlePreStake 事件 CSV 报表

## 统计口径

从 `dgai_staking_stake_events` 导出当前配置的 DGAIStaking 合约下 `is_handle_pre_stake = true` 的记录。一条 `Stake` 日志对应 CSV 一行，同一钱包、同一交易的多条事件均保留，按区块高度、日志索引升序排列。终端日志另输出事件数、总金额和区块范围。

现有爬块程序读取交易 input，通过 ABI 解析顶层调用方法；方法名为 `handlePreStake` 时将对应 `Stake` 标记为 `is_handle_pre_stake = true`。导出复用这个标识，不重新请求 RPC。报表金额代表这些历史事件的入账金额，不代表钱包现在的剩余质押量。

时间筛选使用链上的 `block_timestamp`。日期 `YYYY-MM-DD` 按 UTC 解释，`--from` 包含起点，日期形式的 `--to` 包含当天。精确时间需带 `Z` 或时区偏移，精确时间形式的 `--to` 不包含终点。

## 服务器手动执行

在 `~/dgrid-monitor-data/dgrid-data` 中执行。沿用项目 `.env` 配置和外部 Docker 网络 `dgrid-network`。

导出所有已记录的 handlePreStake 事件：

```bash
docker compose -f docker-compose.handle-pre-stake-report.yml run --build --rm handle-pre-stake-report
```

按 UTC 日期筛选，例如包含 2026 年 11 月 1 日到 30 日：

```bash
docker compose -f docker-compose.handle-pre-stake-report.yml run --build --rm \
  handle-pre-stake-report npm run staking:handle-pre-stake-report -- \
  --from 2026-11-01 --to 2026-11-30
```

按北京时间筛选同一个自然月：

```bash
docker compose -f docker-compose.handle-pre-stake-report.yml run --build --rm \
  handle-pre-stake-report npm run staking:handle-pre-stake-report -- \
  --from 2026-11-01T00:00:00+08:00 --to 2026-12-01T00:00:00+08:00
```

也支持仅指定起点或终点。输出是标准 `.csv` 文件，保存在服务器项目目录的上一层，即 `~/dgrid-monitor-data/`，命名为 `handle-pre-stake-report-<运行时间>-<唯一编号>.csv`。Compose 将上一层目录挂载为容器内的 `/output`，日志显示的 `/output/<文件名>` 对应服务器上的 `~/dgrid-monitor-data/<文件名>`。任务使用独立镜像 `dgrid-data:handle-pre-stake-report` 和一次性容器。数据库事务为只读，分页导出时使用固定的数据视图。全部写完且核对行数、金额合计后，将 `.tmp` 文件改名为正式 CSV。

本地已有依赖和可访问的数据库时，也可以执行：

```bash
npm run build
npm run staking:handle-pre-stake-report -- --from 2026-11-01 --to 2026-11-30
```

本地默认输出到当前工作目录的上一层。`HANDLE_PRE_STAKE_REPORT_OUTPUT_DIR` 可修改输出目录，`HANDLE_PRE_STAKE_REPORT_PAGE_SIZE` 可修改单次数据库读取行数，默认 1000，上限 10000。

## CSV 字段

| 字段 | 含义 |
| --- | --- |
| `transaction_hash` | 交易哈希，同一交易的多条事件会重复出现 |
| `block_timestamp` | 链上区块时间戳，秒 |
| `amount` | 质押金额，原始金额除以 `10^18`，精确转换为十进制 |
| `block_number` | 事件的区块高度 |
| `block_time_utc` | 链上区块时间，ISO 格式，`Z` 表示 UTC |
| `wallet` | Stake 事件的 staker，统一小写 |
| `node_id` | 事件中的节点编号 |
| `log_index` | 日志索引，与交易哈希共同标识一条事件 |

金额转换使用整数运算，CSV 保留全部小数精度。Excel 自动打开可能对长数字进行舍入，核对精确金额时请按文本导入金额列。

## 历史数据限制

导出的是执行开始时已经入库且标记成功的数据。若历史记录在添加标识前入库、未补标，或顶层方法解析失败而记为 `false`，这些记录不会匹配。现有 `src/backfill-handle-pre-stake.ts` 可重新读取历史交易并补标；该操作需要 RPC、会更新数据库，导出程序不会自动执行。

现有分类依据顶层交易方法，不能识别经其他合约内部调用的 handlePreStake。若业务存在这类调用，需要交易 trace 等额外证据完善分类。

若已标记记录缺少 `block_timestamp`，日志会输出告警。指定时间范围时无法确定它们属于哪个范围，因此不导出；全量导出则保留记录、时间留空。程序不使用数据库入库时间代替链上时间。
