/**
 * Ops script for the verifying paymaster of member accounts (ADR 0011 §4).
 * Testnet only. Without `--yes`, it prints what it would do and sends nothing.
 *
 *   pnpm --filter api aa:paymaster status
 *   pnpm --filter api aa:paymaster deploy --yes          # deploy + 0.3 deposit
 *   pnpm --filter api aa:paymaster deposit 0.5 --yes     # top up the EntryPoint deposit
 *   pnpm --filter api aa:paymaster fund-executor 0.3 --yes
 *
 * Env: AA_DEPLOYER_PRIVATE_KEY (pays, never stored in the app),
 * AA_PAYMASTER_SIGNER_PRIVATE_KEY or AA_PAYMASTER_SIGNER_ADDRESS (verifying
 * signer), AA_PAYMASTER_ADDRESS (after deploy), AA_BUNDLER_EXECUTOR_ADDRESS,
 * INTUITION_RPC_URL (optional).
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { intuitionTestnet } from "@0xintuition/deployments";
import { ENTRY_POINT_V07 } from "@allaboard/blockchain";
import {
  createPublicClient,
  createWalletClient,
  formatEther,
  getAddress,
  http,
  isAddress,
  parseAbi,
  parseEther,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const DEFAULT_DEPOSIT = "0.3";

const paymasterAbi = parseAbi([
  "function deposit() payable",
  "function getDeposit() view returns (uint256)",
  "function verifyingSigner() view returns (address)",
  "function entryPoint() view returns (address)",
]);

function fail(message: string): never {
  console.error(`aa:paymaster: ${message}`);
  process.exit(1);
}

function envAddress(name: string): Address | null {
  const raw = process.env[name]?.trim();
  if (!raw) return null;
  if (!isAddress(raw)) fail(`${name} is not an address`);
  return getAddress(raw);
}

function signerAddress(): Address {
  const key = process.env.AA_PAYMASTER_SIGNER_PRIVATE_KEY?.trim();
  if (key) return privateKeyToAccount(key as Hex).address;
  return (
    envAddress("AA_PAYMASTER_SIGNER_ADDRESS") ??
    fail("set AA_PAYMASTER_SIGNER_PRIVATE_KEY or AA_PAYMASTER_SIGNER_ADDRESS")
  );
}

const [command = "status", ...rest] = process.argv.slice(2);
const confirmed = rest.includes("--yes");
const amountArg = rest.find((arg) => /^\d+(\.\d+)?$/.test(arg));

const transport = http(process.env.INTUITION_RPC_URL?.trim() || undefined);
const chain = createPublicClient({ chain: intuitionTestnet, transport });
if ((await chain.getChainId()) !== 13579) fail("testnet 13579 only");

function deployer() {
  const key = process.env.AA_DEPLOYER_PRIVATE_KEY?.trim();
  if (!key) fail("AA_DEPLOYER_PRIVATE_KEY is required to send transactions");
  const account = privateKeyToAccount(key as Hex);
  return {
    account,
    wallet: createWalletClient({ account, chain: intuitionTestnet, transport }),
  };
}

async function show(paymaster: Address | null) {
  if (paymaster) {
    const [deposit, signer, entryPoint] = await Promise.all([
      chain.readContract({ address: paymaster, abi: paymasterAbi, functionName: "getDeposit" }),
      chain.readContract({ address: paymaster, abi: paymasterAbi, functionName: "verifyingSigner" }),
      chain.readContract({ address: paymaster, abi: paymasterAbi, functionName: "entryPoint" }),
    ]);
    console.log(`paymaster        ${paymaster}`);
    console.log(`  entry point    ${entryPoint}`);
    console.log(`  signer         ${signer}`);
    console.log(`  deposit        ${formatEther(deposit)} tTRUST`);
  } else {
    console.log("paymaster        (AA_PAYMASTER_ADDRESS unset)");
  }
  const executor = envAddress("AA_BUNDLER_EXECUTOR_ADDRESS");
  if (executor) {
    console.log(`executor         ${executor} ${formatEther(await chain.getBalance({ address: executor }))} tTRUST`);
  }
}

if (command === "status") {
  await show(envAddress("AA_PAYMASTER_ADDRESS"));
} else if (command === "deploy") {
  const signer = signerAddress();
  const amount = parseEther(amountArg ?? DEFAULT_DEPOSIT);
  console.log(`deploy VerifyingPaymaster(entryPoint ${ENTRY_POINT_V07}, signer ${signer}), deposit ${formatEther(amount)} tTRUST`);
  if (!confirmed) fail("dry run; add --yes to send");
  const require = createRequire(import.meta.url);
  const artifact = JSON.parse(
    readFileSync(
      require.resolve("@account-abstraction/contracts/artifacts/VerifyingPaymaster.json"),
      "utf8",
    ),
  ) as { abi: unknown[]; bytecode: Hex };
  const { wallet } = deployer();
  const hash = await wallet.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args: [ENTRY_POINT_V07, signer],
  });
  const receipt = await chain.waitForTransactionReceipt({ hash });
  const paymaster = receipt.contractAddress ?? fail(`no contract address in ${hash}`);
  console.log(`deployed ${paymaster} (tx ${hash})`);
  await chain.waitForTransactionReceipt({
    hash: await wallet.writeContract({ address: paymaster, abi: paymasterAbi, functionName: "deposit", value: amount }),
  });
  await show(paymaster);
  console.log(`set AA_PAYMASTER_ADDRESS=${paymaster} in the API environment`);
} else if (command === "deposit") {
  const paymaster = envAddress("AA_PAYMASTER_ADDRESS") ?? fail("AA_PAYMASTER_ADDRESS is required");
  const amount = parseEther(amountArg ?? fail("amount required, e.g. deposit 0.5"));
  console.log(`deposit ${formatEther(amount)} tTRUST on ${paymaster}`);
  if (!confirmed) fail("dry run; add --yes to send");
  const { wallet } = deployer();
  await chain.waitForTransactionReceipt({
    hash: await wallet.writeContract({ address: paymaster, abi: paymasterAbi, functionName: "deposit", value: amount }),
  });
  await show(paymaster);
} else if (command === "fund-executor") {
  const executor = envAddress("AA_BUNDLER_EXECUTOR_ADDRESS") ?? fail("AA_BUNDLER_EXECUTOR_ADDRESS is required");
  const amount = parseEther(amountArg ?? fail("amount required, e.g. fund-executor 0.3"));
  console.log(`send ${formatEther(amount)} tTRUST to executor ${executor}`);
  if (!confirmed) fail("dry run; add --yes to send");
  const { wallet } = deployer();
  await chain.waitForTransactionReceipt({ hash: await wallet.sendTransaction({ to: executor, value: amount }) });
  await show(envAddress("AA_PAYMASTER_ADDRESS"));
} else {
  fail(`unknown command ${command} (status | deploy | deposit <amount> | fund-executor <amount>)`);
}
