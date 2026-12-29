import { LambdaClient, PutFunctionConcurrencyCommand } from "@aws-sdk/client-lambda";

// With zero reserved concurrency Lambda refuses every request before our code runs.
export const handler = async () => {
  await new LambdaClient().send(
    new PutFunctionConcurrencyCommand({
      FunctionName: process.env.API_FUNCTION,
      ReservedConcurrentExecutions: 0,
    })
  );
};
