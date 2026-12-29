# The backend on AWS Lambda, from the same Dockerfile used everywhere else.

locals {
  name    = "bagirata-api"
  backend = "${path.module}/../backend"

  # Everything that ends up in the image. Its fingerprint is the image tag, so changed code
  # gets a new image and unchanged code is not built again.
  image_files = sort(flatten([
    for pattern in ["Dockerfile", ".dockerignore", "package*.json", "prisma/schema.prisma", "models/*", "src/**/*.js"] :
    tolist(fileset(local.backend, pattern))
  ]))
  image_tag = substr(sha256(join("\n", [
    for file in local.image_files : "${file} ${filesha256("${local.backend}/${file}")}"
  ])), 0, 12)
}

resource "aws_ecr_repository" "api" {
  name         = local.name
  force_delete = true # or "terraform destroy" would stop at a repository with images in it
}

resource "aws_ecr_lifecycle_policy" "api" {
  repository = aws_ecr_repository.api.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Storage is billed, so keep only the last 3 versions"
      selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 3 }
      action       = { type = "expire" }
    }]
  })
}

# Lambda can only be created once its image exists, so the build is part of the apply.
resource "terraform_data" "image" {
  triggers_replace = "${aws_ecr_repository.api.repository_url}:${local.image_tag}"

  provisioner "local-exec" {
    working_dir = local.backend
    interpreter = ["bash", "-c"]
    environment = {
      IMAGE    = self.triggers_replace
      REGISTRY = split("/", self.triggers_replace)[0]
      REGION   = var.region
    }
    # Lambda rejects images that carry Docker's provenance metadata. The push is tried three
    # times: it's a large upload, and a new try continues with the layers still missing.
    command = <<-EOT
      set -euo pipefail
      aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$REGISTRY"
      docker build --platform linux/arm64 --provenance=false --target lambda --tag "$IMAGE" .
      docker push "$IMAGE" || docker push "$IMAGE" || docker push "$IMAGE"
    EOT
  }
}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "api" {
  name               = local.name
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy_attachment" "api_logs" {
  role       = aws_iam_role.api.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/aws/lambda/${local.name}"
  retention_in_days = 14 # the default is to keep, and bill, logs forever
}

resource "aws_lambda_function" "api" {
  function_name = local.name
  role          = aws_iam_role.api.arn
  package_type  = "Image"
  image_uri     = terraform_data.image.triggers_replace
  architectures = ["arm64"] # about 20% cheaper than x86, and builds natively on Apple chips
  # Lambda hands out CPU by memory: 1769 MB is one full core, which is all the OCR uses.
  memory_size                    = 2048
  timeout                        = 90
  reserved_concurrent_executions = var.max_concurrency

  environment {
    variables = {
      DATABASE_URL       = var.database_url
      JWT_SECRET         = var.jwt_secret
      GOOGLE_CLIENT_ID   = var.google_client_id
      OPENROUTER_API_KEY = var.openrouter_api_key
    }
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.api.name
  }
}

# Public, like any API: the app does its own login check. With NONE, the provider also adds
# the two permissions AWS wants before it lets the public use the address.
resource "aws_lambda_function_url" "api" {
  function_name      = aws_lambda_function.api.function_name
  authorization_type = "NONE"
}
