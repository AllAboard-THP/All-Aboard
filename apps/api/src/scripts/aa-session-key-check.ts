/**
 * Read-only check of a device session key's on-chain policies (ADR 0011 §3a,
 * #214). Asks each policy contract, through `eth_call` from the account, what
 * it does with typical operations: nothing is sent, nothing is spent.
 *
 *   pnpm --filter api aa:session-key-check <account> <permissionId> [termId]
 *
 * Expected for a fresh key: deposit ≤ cap to the account allowed (batch too),
 * other receiver or value above the cap refused, rate limit allowed until the
 * quota is used, timestamp window ending 30 days after approval.
 * Env: INTUITION_RPC_URL (optional), INTUITION_MULTIVAULT_ADDRESS (optional).
 */
import {
  encodeKernelExecute,
  multiVaultDepositCall,
  multiVaultRedeemCall,
  SESSION_KEY_CONTRACTS,
} from "@allaboard/blockchain";
import { intuitionTestnet } from "@0xintuition/deployments";
import {
  createPublicClient,
  getAddress,
  http,
  isAddress,
  pad,
  parseAbi,
  parseEther,
  type Address,
  type Hex,
} from "viem";
import { INTUITION_TESTNET_MULTIVAULT_ADDRESS } from "../intuition/chain.js";

const [accountArg, permissionArg, termArg] = process.argv.slice(2);
if (!accountArg || !isAddress(accountArg) || !permissionArg || !/^0x[0-9a-fA-F]{8}$/.test(permissionArg)) {
  console.error("usage: aa:session-key-check <account> <permissionId 0x…8 hex> [termId]");
  process.exit(1);
}
const account = getAddress(accountArg);
const policyId = pad(permissionArg as Hex, { dir: "right", size: 32 });
const multiVault = getAddress(
  process.env.INTUITION_MULTIVAULT_ADDRESS?.trim() || INTUITION_TESTNET_MULTIVAULT_ADDRESS,
);
const termId = (termArg ?? `0x${"00".repeat(31)}01`) as Hex;
const client = createPublicClient({
  chain: intuitionTestnet,
  transport: http(process.env.INTUITION_RPC_URL?.trim() || undefined),
});

const policyAbi = parseAbi([
  "function checkUserOpPolicy(bytes32 id, (address sender,uint256 nonce,bytes initCode,bytes callData,bytes32 accountGasLimits,uint256 preVerificationGas,bytes32 gasFees,bytes paymasterAndData,bytes signature) userOp) payable returns (uint256)",
]);

function userOp(callData: Hex) {
  return {
    sender: account,
    nonce: 0n,
    initCode: "0x" as Hex,
    callData,
    accountGasLimits: pad("0x", { size: 32 }),
    preVerificationGas: 0n,
    gasFees: pad("0x", { size: 32 }),
    paymasterAndData: "0x" as Hex,
    signature: "0x" as Hex,
  };
}

async function check(policy: Address, callData: Hex): Promise<string> {
  try {
    const result: bigint = await client.readContract({
      address: policy,
      abi: policyAbi,
      functionName: "checkUserOpPolicy",
      args: [policyId, userOp(callData)],
      account,
    });
    if (result === 0n) return "allowed";
    // 1 = SIG_VALIDATION_FAILED: the account refuses the operation (rate limit used up).
    if (result === 1n) return "refused (policy failed)";
    return `validation data 0x${result.toString(16)}`;
  } catch (error) {
    return `refused (${(error as Error).message.split("\n")[0]?.slice(0, 80)})`;
  }
}

const position = { multiVault, receiver: account, termId };
const deposit = (value: bigint, receiver: Address = account) =>
  multiVaultDepositCall({ ...position, receiver }, value);

const cases: [string, Address, Hex][] = [
  ["call: deposit 0.01 to the account", SESSION_KEY_CONTRACTS.callPolicy, encodeKernelExecute([deposit(parseEther("0.01"))])],
  ["call: batch of two deposits", SESSION_KEY_CONTRACTS.callPolicy, encodeKernelExecute([deposit(parseEther("0.01")), deposit(parseEther("0.01"))])],
  ["call: redeem to the account", SESSION_KEY_CONTRACTS.callPolicy, encodeKernelExecute([multiVaultRedeemCall(position, 1n)])],
  ["call: deposit above the cap", SESSION_KEY_CONTRACTS.callPolicy, encodeKernelExecute([deposit(parseEther("0.02"))])],
  ["call: deposit to another receiver", SESSION_KEY_CONTRACTS.callPolicy, encodeKernelExecute([deposit(parseEther("0.01"), multiVault)])],
  ["call: plain transfer out", SESSION_KEY_CONTRACTS.callPolicy, encodeKernelExecute([{ to: multiVault, value: 1n, data: "0x" }])],
  ["rate limit: one more operation", SESSION_KEY_CONTRACTS.rateLimitPolicy, encodeKernelExecute([deposit(parseEther("0.01"))])],
  ["timestamp: window", SESSION_KEY_CONTRACTS.timestampPolicy, encodeKernelExecute([deposit(parseEther("0.01"))])],
];

if ((await client.getChainId()) !== 13579) {
  console.error("testnet 13579 only");
  process.exit(1);
}
for (const [label, policy, callData] of cases) {
  const result = await check(policy, callData);
  const window =
    label.startsWith("timestamp") && result.startsWith("validation data") ?
      (() => {
        const data = BigInt(result.split(" ").at(-1)!);
        const validUntil = Number((data >> 160n) & 0xffffffffffffn);
        const validAfter = Number(data >> 208n);
        return ` → valid after ${new Date(validAfter * 1000).toISOString()}, until ${new Date(validUntil * 1000).toISOString()}`;
      })()
    : "";
  console.log(`${label.padEnd(36)} ${result}${window}`);
}
