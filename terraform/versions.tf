# Phase 6 (optional bonus): a second environment, separate from the CDK app,
# with its own folder and its own state file (local, never committed).
terraform {
  required_version = ">= 1.6"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

# Region and credentials come from the AWS CLI profile (AWS_PROFILE / AWS_REGION),
# the same way the CDK stacks get them.
provider "aws" {}
