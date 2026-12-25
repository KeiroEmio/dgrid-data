# DGrid Data API 接口列表

## 基础信息

```text
Base URL: https://ai-admin.dgrid.ai/data-api/v1
Swagger: https://ai-admin.dgrid.ai/data-api/v1/docs
```

说明：

```text
外部请求路径：/data-api/v1/*
网关/鉴权服务转发到 DGrid API 服务内部路径：/api/*
```

例如：

```text
https://ai-admin.dgrid.ai/data-api/v1/health
-> DGrid API 内部 /api/health
```

---

## 1. 健康检查

### GET `/health`

用途：检查 API 服务是否正常。

请求示例：

```bash
curl https://ai-admin.dgrid.ai/data-api/v1/health
```

返回示例：

```json
{
  "ok": true
}
```

---

## 2. 原始链上事件

### GET `/events`

用途：分页查询原始链上事件。

Query 参数：

| 参数 | 必填 | 类型 | 说明 | 示例 |
|---|---|---|---|---|
| contractName | 否 | string | 合约名称 | `DGAIStaking` / `DgridStakePool` |
| eventName | 否 | string | 事件名称 | `Stake` / `Unstake` / `Claim` / `RestakeDGAI` / `RestakeRewardCall` / `ClaimUnstake` / `Harvest` |
| fromBlock | 否 | string | 起始区块 | `117963796` |
| toBlock | 否 | string | 结束区块 | `124000000` |
| limit | 否 | number | 每页数量 | `20` |
| offset | 否 | number | 偏移量 | `0` |

请求示例：

```bash
curl "https://ai-admin.dgrid.ai/data-api/v1/events?limit=20&offset=0"
curl "https://ai-admin.dgrid.ai/data-api/v1/events?contractName=DGAIStaking&eventName=Stake&limit=20&offset=0"
```

返回结构：

```ts
type EventsResponse = {
  limit: number;
  offset: number;
  items: Array<{
    contractName: string;
    contractAddress: string;
    eventName: string;
    blockNumber: string;
    transactionHash: string;
    logIndex: number;
    args: Record<string, unknown>;
    createdAt: string;
  }>;
};
```

---

### GET `/events/summary`

用途：统计原始事件数量。

请求示例：

```bash
curl https://ai-admin.dgrid.ai/data-api/v1/events/summary
```

返回结构：

```ts
type EventsSummaryResponse = Array<{
  contractName: string;
  eventName: string;
  count: number;
}>;
```

---

## 3. 爬虫状态

### GET `/indexer/states`

用途：查询当前爬虫进度、下次开始区块、错误状态等。

请求示例：

```bash
curl https://ai-admin.dgrid.ai/data-api/v1/indexer/states
```

返回结构：

```ts
type IndexerStatesResponse = Array<{
  indexerName: string;
  nextBlock: string;
  lastSyncedBlock: string | null;
  status: string;
  lastError: string | null;
  updatedAt: string;
}>;
```

---

## 4. StakePool 挖矿统计

数据来源：`DgridStakePool`、`Harvest`、`RestakeRewardCall`、accPerShare 释放逻辑。

复投按 `RestakeRewardCall.day`（目标仓位 ID）统计，不区分普通池和 Boost 来源。`360` 为旧 360 天仓位，`3600` 为新 360 天仓位。总览、趋势和 `accpershareReward/claimInfo/get` 均分开返回三个仓位的原始金额（18 位精度），无数据时为字符串 `"0"`。

推荐前端使用这三个接口：

```text
GET /stakePool/mining/overview
GET /stakePool/mining/trend
GET /stakePool/mining/flows
```

---

### GET `/stakePool/mining/overview`

用途：挖矿统计页面顶部累计数据。

请求示例：

```bash
curl https://ai-admin.dgrid.ai/data-api/v1/stakePool/mining/overview
```

返回结构：

```ts
type MiningOverviewResponse = {
  earnedRaw: string;
  restaked180Raw: string;
  restaked360Raw: string;
  restaked3600Raw: string;
  claimedNetRaw: string;
  rewardFeeRaw: string;
  pendingRaw: string;
  restakeConversionRate: string;
};
```

字段说明：

| 字段 | 说明 |
|---|---|
| earnedRaw | 累计挖矿收益，raw 18 位精度 |
| restaked180Raw | 累计复投 180 天金额 |
| restaked360Raw | 累计复投旧 360 天仓位的金额 |
| restaked3600Raw | 累计复投新 360 天仓位的金额 |
| claimedNetRaw | 累计领取到账金额 |
| rewardFeeRaw | 累计 Harvest 手续费 |
| pendingRaw | `earnedRaw - claimedNetRaw - rewardFeeRaw - 三个仓位复投总额` |
| restakeConversionRate | 三个仓位复投总额除以 `earnedRaw`，收益为零时返回 `"0"` |

---

### GET `/stakePool/mining/trend`

用途：挖矿收益趋势图。

Query 参数：

| 参数 | 必填 | 类型 | 说明 | 默认值 | 示例 |
|---|---|---|---|---|---|
| days | 否 | number | 最近多少天，范围 1-365 | `30` | `30` |
| interval | 否 | string | 时间粒度，目前只支持 `day` | `day` | `day` |

请求示例：

```bash
curl "https://ai-admin.dgrid.ai/data-api/v1/stakePool/mining/trend?days=30&interval=day"
```

返回结构：

```ts
type MiningTrendResponse = {
  interval: 'day';
  days: number;
  items: Array<{
    date: string;
    claimedNetRaw: string;
    restaked180Raw: string;
    restaked360Raw: string;
    restaked3600Raw: string;
    claimedEvents: number;
    restakeEvents: number;
  }>;
};
```

---

### GET `/stakePool/mining/flows`

用途：挖矿收益流水表。

Query 参数：

| 参数 | 必填 | 类型 | 说明 | 示例 |
|---|---|---|---|---|
| wallet | 否 | string | 钱包地址过滤 | `0x...` |
| action | 否 | string | 流水类型 | `claim` / `restake` |
| day | 否 | number | 复投目标仓位 ID | `180` / `360` / `3600` |
| limit | 否 | number | 每页数量，默认 50，最大 200 | `20` |
| offset | 否 | number | 偏移量 | `0` |

请求示例：

```bash
curl "https://ai-admin.dgrid.ai/data-api/v1/stakePool/mining/flows?limit=20&offset=0"
curl "https://ai-admin.dgrid.ai/data-api/v1/stakePool/mining/flows?action=restake&day=180&limit=20&offset=0"
curl "https://ai-admin.dgrid.ai/data-api/v1/stakePool/mining/flows?wallet=0x0000000000000000000000000000000000000000&limit=20&offset=0"
```

返回结构：

```ts
type MiningFlowsResponse = {
  limit: number;
  offset: number;
  items: Array<{
    action: 'claim' | 'restake';
    wallet: string;
    day: string | null;
    amountRaw: string;
    feeRaw: string;
    transactionHash: string;
    blockNumber: string;
    logIndex: number;
    createdAt: string;
  }>;
};
```

---

## 5. Staking 质押收益统计

数据来源：`DGAIStaking`、`Stake`、`Unstake`、`Claim`、`RestakeDGAI`、`ClaimUnstake`、fixedRate 增量状态表。

推荐前端使用这三个接口：

```text
GET /staking/overview
GET /staking/trend
GET /staking/flows
```

---

### GET `/staking/overview`

用途：质押统计页面顶部累计数据和当前质押本金模块。

请求示例：

```bash
curl https://ai-admin.dgrid.ai/data-api/v1/staking/overview
```

返回结构：

```ts
type StakingOverviewResponse = {
  earnedRaw: string;
  claimedNetRaw: string;
  unprocessedRaw: string;
  restaked180Raw: string;
  restaked360Raw: string;
  restaked3600Raw: string;
  restakeConversionRate: string;
  cumulativeRestakeRate: string;
  principalRaw: string;
  activeRaw: string;
  unlockingRaw: string;
  withdrawableRaw: string;
  counts: {
    lifetimeRewardWallets: number;
  };
};
```

字段说明：

| 字段 | 说明 |
|---|---|
| earnedRaw | 累计质押收益，raw 18 位精度 |
| claimedNetRaw | 累计收益到账 |
| unprocessedRaw | 未处理收益，口径为 `earnedRaw - claimedNetRaw - restaked180Raw - restaked360Raw` |
| restaked180Raw | 累计复投 180 天金额 |
| restaked360Raw | 累计复投 360 天金额 |
| restaked3600Raw | 累计复投到新仓位 `tierId=3600` 的金额，实际锁定期为 360 天；无数据时为 `"0"` |
| restakeConversionRate | 累计收益复投率 |
| cumulativeRestakeRate | 累计收益复投率，兼容字段 |
| principalRaw | 当前计息本金总额 |
| activeRaw | 活跃本金 |
| unlockingRaw | 解锁中本金 |
| withdrawableRaw | 到期可提本金 |
| counts.lifetimeRewardWallets | 历史上领取或复投过 180/360 天质押奖励的钱包数，按钱包地址去重 |

---

### GET `/staking/trend`

用途：质押收益趋势图和区间分析。

`restaked180Raw`、`restaked360Raw`、`restaked3600Raw` 分别按复投目标仓位 `target_day=180/360/3600` 统计，互不合并。`3600` 是新仓位标识，实际锁定期为 360 天；无复投数据时返回字符串 `"0"`。`claimedNetRaw`、`stakeRaw`、`unstakeRaw` 及对应事件数包含 `180/360/3600` 三种仓位。

本金来源新增统计字段：`directStakeRaw` 是用户直接质押金额，`miningRestakeRaw` 是挖矿收益复投金额，`stakingRestakeRaw` 是质押收益复投金额。三类金额对应事件数分别为 `directStakeEvents`、`miningRestakeEvents`、`stakingRestakeEvents`。三类来源合计与 `stakeRaw` 同口径。合约复投会同时产生复投标记事件和 `Stake` 事件；统计时按同一交易中的用户、目标节点、仓位 ID、金额关联，复投金额只按标记事件记一次，匹配到标记的 `Stake` 不归入直接质押。

兼容字段 `restakeEvents` 仍表示质押收益复投（`RestakeDGAI`）事件数；新加的 `miningRestakeEvents`、`stakingRestakeEvents` 分别对应挖矿收益复投和质押收益复投的本金来源统计。

Query 参数：

| 参数 | 必填 | 类型 | 说明 | 默认值 | 示例 |
|---|---|---|---|---|---|
| days | 否 | number | 最近多少天，范围 1-365 | `30` | `30` |
| interval | 否 | string | 时间粒度，目前只支持 `day` | `day` | `day` |

请求示例：

```bash
curl "https://ai-admin.dgrid.ai/data-api/v1/staking/trend?days=30&interval=day"
```

返回结构：

```ts
type StakingTrendResponse = {
  interval: 'day';
  days: number;
  items: Array<{
    date: string;
    claimedNetRaw: string;
    restaked180Raw: string;
    restaked360Raw: string;
    restaked3600Raw: string;
    stakeRaw: string;
    directStakeRaw: string;
    miningRestakeRaw: string;
    stakingRestakeRaw: string;
    unstakeRaw: string;
    claimUnstakeRaw: string;
    claimEvents: number;
    restakeEvents: number;
    stakeEvents: number;
    directStakeEvents: number;
    miningRestakeEvents: number;
    stakingRestakeEvents: number;
    unstakeEvents: number;
    claimUnstakeEvents: number;
  }>;
};
```

---

### GET `/staking/flows`

用途：质押收益流水表。

Query 参数：

| 参数 | 必填 | 类型 | 说明 | 示例 |
|---|---|---|---|---|
| wallet | 否 | string | 钱包地址过滤 | `0x...` |
| action | 否 | string | 流水类型 | `stake` / `unstake` / `claim` / `restake` / `claimUnstake` |
| day | 否 | number | 质押目标仓位 ID | `180` / `360` / `3600` |
| from | 否 | string | 开始时间，ISO-8601 且带时区；包含该时刻 | `2026-12-01T00:00:00Z` |
| to | 否 | string | 结束时间，ISO-8601 且带时区；不包含该时刻 | `2026-12-22T00:00:00Z` |
| source | 否 | string | 本金新增来源；仅匹配 stake/restake 流水 | `direct` / `miningRestake` / `stakingRestake` |
| limit | 否 | number | 每页数量，默认 50，最大 200 | `20` |
| offset | 否 | number | 偏移量 | `0` |

时间范围按 UTC 时间戳过滤，`from` 包含、`to` 不包含；省略两个参数时为全部时间。`total` 和 `actionSummaries` 在全部筛选条件应用后、分页前计算。每个 `actionSummaries` 项包含该动作的总 `amountRaw` 和 `count`，金额是 18 位精度原始整数；当前页大小不会改变它们。

来源取值为 `direct`（用户直接质押）、`miningRestake`（挖矿收益复投）、`stakingRestake`（质押收益复投）。`source` 只会命中本金新增流水：直接质押的 action 是 `stake`，两种复投 action 是 `restake`；其他 action 的 `source` 返回 `null`。所有来源筛选都与钱包、动作、仓位及时间筛选共同生效。仓位 `360` 是旧 360 天方案，`3600` 是新 360 天方案。

请求示例：

```bash
curl "https://ai-admin.dgrid.ai/data-api/v1/staking/flows?limit=20&offset=0"
curl "https://ai-admin.dgrid.ai/data-api/v1/staking/flows?action=stake&day=180&limit=20&offset=0"
curl "https://ai-admin.dgrid.ai/data-api/v1/staking/flows?action=restake&day=360&limit=20&offset=0"
curl "https://ai-admin.dgrid.ai/data-api/v1/staking/flows?from=2026-12-01T00%3A00%3A00Z&to=2026-12-22T00%3A00%3A00Z&source=miningRestake&day=3600&limit=20&offset=0"
curl "https://ai-admin.dgrid.ai/data-api/v1/staking/flows?wallet=0x0000000000000000000000000000000000000000&limit=20&offset=0"
```

返回结构：

```ts
type StakingFlowsResponse = {
  limit: number;
  offset: number;
  total: number;
  actionSummaries: Array<{
    action: 'stake' | 'unstake' | 'claim' | 'restake' | 'claimUnstake';
    amountRaw: string;
    count: number;
  }>;
  items: Array<{
    action: 'stake' | 'unstake' | 'claim' | 'restake' | 'claimUnstake';
    source: 'direct' | 'miningRestake' | 'stakingRestake' | null;
    wallet: string;
    day: string | null;
    amountRaw: string;
    transactionHash: string;
    blockNumber: string;
    logIndex: number;
    createdAt: string;
  }>;
};
```

`total` 和 `actionSummaries` 都在应用全部筛选条件后、分页前计算。`amountRaw` 为 18 位精度整数。`from`/`to` 使用 `[from, to)` 时间范围；省略时不限制时间。无 `source` 的非本金流水返回 `source: null`。`stake` action 只列直接质押；两类复投统一列为 `restake`，由 `source` 区分。这样每笔新增本金只出现一次。`day` 支持 `180`、旧 360 天仓位 `360` 和新 360 天仓位 `3600`。

---

### GET `/staking/snapshots`

用途：列出最近 100 个已完成的每日 staking positions 快照。快照固定在对应日期 UTC 00:00 时刻之前的最后一个区块。

面向服务端消费方的完整同步、续传和幂等处理说明见 [SNAPSHOT_API_INTEGRATION.md](./SNAPSHOT_API_INTEGRATION.md)。

快照任务由独立的 `dgrid-data-snapshot` 服务运行：启动时补齐当天快照，完成后等待下一个 UTC 00:00；若爬虫尚未同步到目标区块或执行失败，则按 `STAKING_SNAPSHOT_RETRY_DELAY_MS` 重试。候选钱包是目标区块之前曾在 nodeId 2/3 发生 Stake，或曾通过 ChangeNode 迁入 nodeId 2/3 的地址并集；地址统一转小写并去重，然后在目标历史区块读取合约 positions，仅保存 nodeId 2/3。

快照 position 的 `day` 字段保持原名称，但写入的是链上 `getPositions.tierId`（仓位标识），不是 `getPositions.day`（实际锁定天数）。例如 `day="360"` 是旧 360 天 / 90% 仓位，`day="3600"` 是新 360 天 / 80% 仓位；两者实际锁定天数均为 360。消费端应按 `day` 区分仓位，不要把 `3600` 当作 3600 天。

返回结构：

```ts
type StakingSnapshotsResponse = Array<{
  snapshotDate: string;
  blockNumber: string;
  blockTimestamp: string;
  blockHash: string;
  totalWallets: string;
  storedWallets: string;
}>;
```

### GET `/staking/snapshots/:date`

用途：按钱包地址分页读取指定日期中 nodeId 为 2 或 3 的质押 positions。仅返回至少有一个匹配 position 的钱包。

Query 参数：

| 参数 | 必填 | 类型 | 说明 | 默认值 |
|---|---|---|---|---|
| limit | 否 | number | 每页钱包数，范围 1-500 | `200` |
| after | 否 | string | 上一页返回的 `nextCursor` 钱包地址，按小写地址 keyset 分页 | - |

请求示例：

```bash
curl "https://ai-admin.dgrid.ai/data-api/v1/staking/snapshots/2026-11-09?limit=200"
curl "https://ai-admin.dgrid.ai/data-api/v1/staking/snapshots/2026-11-09?limit=200&after=0x0000000000000000000000000000000000000000"
```

返回结构：

```ts
type StakingSnapshotPageResponse = {
  snapshot: {
    snapshotDate: string;
    blockNumber: string;
    blockTimestamp: string;
    blockHash: string;
    totalWallets: string;
    storedWallets: string;
  };
  items: Array<{
    wallet: string;
    positions: Array<{
      nodeId: string;
      day: string;
      nodeStatus: string;
      nodeOwner: string;
      pendingReward: string;
      lastClaimTime: string;
      amount: string;
      pendingUnstake: string;
      unpaid: string;
      claimedAmount: string;
    }>;
  }>;
  nextCursor: string | null;
};
```

所有 uint/状态数值以十进制字符串返回，避免客户端精度损失。未完成或不存在的日期返回 404；日期格式错误或 limit 超出范围返回 400。

### GET `/staking/snapshots/export`

用途：供其他服务器按 UTC 日期范围稳定分页拉取已完成的快照仓位。`from`、`to` 均为闭区间；未完成的快照不会出现在导出结果中。

Query 参数：

| 参数 | 必填 | 类型 | 说明 | 默认值 |
|---|---|---|---|---|
| from | 是 | string | 起始快照日期，`YYYY-MM-DD` | - |
| to | 是 | string | 结束快照日期，`YYYY-MM-DD` | - |
| limit | 否 | number | 每页 position 数，范围 1-5000 | `1000` |
| cursor | 否 | string | 上一页的 `nextCursor` | - |

请求示例：

```bash
curl "https://ai-admin.dgrid.ai/data-api/v1/staking/snapshots/export?from=2026-11-01&to=2026-11-09&limit=1000"
curl "https://ai-admin.dgrid.ai/data-api/v1/staking/snapshots/export?from=2026-11-01&to=2026-11-09&limit=1000&cursor=<nextCursor>"
```

游标绑定 `from` 和 `to`，修改日期范围后必须从第一页重新拉取。分页顺序固定为 `snapshotDate, wallet, nodeId, day`，与数据库主键一致，因此新增后续日期的快照不会改变已经完成日期的翻页结果。

返回结构：

```ts
type StakingSnapshotExportResponse = {
  schemaVersion: 1;
  from: string;
  to: string;
  items: Array<{
    cursor: string; // 当前记录之后的恢复点
    snapshotDate: string;
    blockNumber: string;
    blockTimestamp: string;
    blockHash: string;
    wallet: string;
    nodeId: string;
    day: string;
    nodeStatus: string;
    nodeOwner: string;
    pendingReward: string;
    lastClaimTime: string;
    amount: string;
    pendingUnstake: string;
    unpaid: string;
    claimedAmount: string;
  }>;
  nextCursor: string | null;
};
```

### GET `/staking/snapshots/export.ndjson`

用途：以 `application/x-ndjson` 分块传输同一份导出数据，适合逐行处理和落库。参数及排序与 JSON 导出相同。

```bash
curl --no-buffer \
  "https://ai-admin.dgrid.ai/data-api/v1/staking/snapshots/export.ndjson?from=2026-11-01&to=2026-11-09&limit=5000"
```

响应第一行为 `metadata`，中间每行为一条 `position`，最后一行为 `checkpoint`。每条 `position` 都带当前记录的 `cursor`；连接中断时，消费端使用最后一条已经成功落库记录的 cursor 继续请求。正常完成一页时也可读取响应头 `X-Next-Cursor` 或末行 `nextCursor`。

```jsonl
{"type":"metadata","schemaVersion":1,"from":"2026-11-01","to":"2026-11-09"}
{"type":"position","cursor":"...","snapshotDate":"2026-11-09","wallet":"0x...","nodeId":"2","day":"180"}
{"type":"checkpoint","rowCount":1000,"nextCursor":"..."}
```

消费端必须以 `(snapshotDate, wallet, nodeId, day)` 作为幂等键。若连接在客户端保存 cursor 之前中断，重复接收到最后一小段数据时应执行 upsert，不应直接追加重复记录。

---

## 6. 底层统计接口

这些接口主要用于调试或兼容旧页面，前端主页面优先使用 mining/staking 三件套接口。

### GET `/stakePool/restakeReward/:day/sum`

用途：统计 `RestakeRewardCall` 指定周期的复投总额。

Path 参数：

| 参数 | 必填 | 类型 | 说明 | 示例 |
|---|---|---|---|---|
| day | 是 | number | 复投目标仓位 ID | `180` / `360` / `3600` |

请求示例：

```bash
curl https://ai-admin.dgrid.ai/data-api/v1/stakePool/restakeReward/180/sum
curl https://ai-admin.dgrid.ai/data-api/v1/stakePool/restakeReward/360/sum
curl https://ai-admin.dgrid.ai/data-api/v1/stakePool/restakeReward/3600/sum
```

返回结构：

```ts
type RestakeRewardSumResponse = {
  day: string;
  total_amount_raw: string;
  total_dgai: string;
  total_events: number;
  total_users: number;
};
```

---

### GET `/stakePool/accpershareReward/get`

用途：按当前 latest block 计算 StakePool accPerShare 总释放收益。

请求示例：

```bash
curl https://ai-admin.dgrid.ai/data-api/v1/stakePool/accpershareReward/get
```

返回结构：

```ts
type AccPerShareRewardResponse = {
  from_block: string;
  latest_block: string;
  reward_block_count: string;
  per_block_share_raw: string;
  total_reward_raw: string;
  total_dgai: string;
};
```

---

### GET `/stakePool/accpershareReward/claimInfo/get`

用途：StakePool accPerShare 收益领取、扣费、复投和未处理收益统计。

请求示例：

```bash
curl https://ai-admin.dgrid.ai/data-api/v1/stakePool/accpershareReward/claimInfo/get
```

返回结构：

```ts
type AccPerShareClaimInfoResponse = {
  earnedRaw: string;
  claimedNetRaw: string;
  rewardFeeRaw: string;
  pendingRaw: string;
  restaked180Raw: string;
  restaked360Raw: string;
  restaked3600Raw: string;
  restakeConversionRate: string;
};
```

---

### GET `/stakePool/fixedRateReward/claimInfo/get`

用途：fixedRate 质押收益统计。

请求示例：

```bash
curl https://ai-admin.dgrid.ai/data-api/v1/stakePool/fixedRateReward/claimInfo/get
```

返回结构：

```ts
type FixedRateClaimInfoResponse = {
  earnedRaw: string;
  claimedNetRaw: string;
  pendingRaw: string;
  unprocessedRaw: string;
  restaked180Raw: string;
  restaked360Raw: string;
  restakeConversionRate: string;
  cumulativeRestakeRate: string;
  principalRaw: string;
  activeRaw: string;
  unlockingRaw: string;
  withdrawableRaw: string;
  counts: {
    lifetimeRewardWallets: number;
  };
};
```

---

## 7. 前端推荐接入清单

挖矿页面：

```text
GET https://ai-admin.dgrid.ai/data-api/v1/stakePool/mining/overview
GET https://ai-admin.dgrid.ai/data-api/v1/stakePool/mining/trend?days=30&interval=day
GET https://ai-admin.dgrid.ai/data-api/v1/stakePool/mining/flows?limit=20&offset=0
```

质押页面：

```text
GET https://ai-admin.dgrid.ai/data-api/v1/staking/overview
GET https://ai-admin.dgrid.ai/data-api/v1/staking/trend?days=30&interval=day
GET https://ai-admin.dgrid.ai/data-api/v1/staking/flows?limit=20&offset=0
```

调试接口：

```text
GET https://ai-admin.dgrid.ai/data-api/v1/health
GET https://ai-admin.dgrid.ai/data-api/v1/docs
GET https://ai-admin.dgrid.ai/data-api/v1/indexer/states
GET https://ai-admin.dgrid.ai/data-api/v1/events?limit=20&offset=0
GET https://ai-admin.dgrid.ai/data-api/v1/events/summary
```
