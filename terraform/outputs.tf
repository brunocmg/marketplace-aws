output "vpc_id" {
  value = aws_vpc.main.id
}

output "public_subnet_ids" {
  value = aws_subnet.public[*].id
}

output "db_endpoint" {
  value = aws_db_instance.main.address
}

# Only the secret's address (ARN), never the password itself.
output "db_secret_arn" {
  value = aws_db_instance.main.master_user_secret[0].secret_arn
}
