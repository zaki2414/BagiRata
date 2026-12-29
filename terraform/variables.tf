variable "region" {
  description = "Same region as the Neon database, so queries stay fast"
  type        = string
  default     = "ap-southeast-1"
}

variable "database_url" {
  description = "Neon connection string (the pooled one)"
  type        = string
  sensitive   = true
}

variable "jwt_secret" {
  description = "Long random text that signs login sessions"
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.jwt_secret) >= 32
    error_message = "Use at least 32 characters."
  }
}

variable "google_client_id" {
  description = "Same client ID as the frontend"
  type        = string
}

variable "openrouter_api_key" {
  description = "Without it, photos are read by the regex parser only"
  type        = string
  sensitive   = true
  default     = ""
}

variable "alert_email" {
  description = "Where cost and traffic warnings go"
  type        = string
}

variable "max_concurrency" {
  description = <<-EOT
    Most requests handled at the same time, and so the ceiling on cost. 0 switches the API
    off. -1 leaves it to the account's own limit - required on new accounts, where that
    limit is only 10 and AWS allows no lower setting per function.
  EOT
  type        = number
  default     = -1
}
