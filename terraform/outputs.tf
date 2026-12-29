output "api_url" {
  description = "Address of the API"
  value       = trimsuffix(aws_lambda_function_url.api.function_url, "/")
}
