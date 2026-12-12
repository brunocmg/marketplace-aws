# Phase 6.2: relational database (RDS PostgreSQL, Single-AZ).
# Private: no public IP. Its only inbound rule (container.tf, Phase 6.3b) opens
# the PostgreSQL port to the container's security group.

# The "streets" RDS may live in: the two public subnets from 6.1 (RDS requires two AZs).
resource "aws_db_subnet_group" "main" {
  name       = "marketplace-db"
  subnet_ids = aws_subnet.public[*].id
}

resource "aws_security_group" "db" {
  name        = "marketplace-db"
  description = "PostgreSQL, reachable only from the container"
  vpc_id      = aws_vpc.main.id
}

resource "aws_db_instance" "main" {
  identifier     = "marketplace-db"
  engine         = "postgres"
  engine_version = "17" # latest 17.x minor version
  instance_class = "db.t4g.micro"

  allocated_storage = 20 # GB, the minimum
  storage_type      = "gp3"
  storage_encrypted = true # AWS managed key (aws/rds), no extra cost

  db_name  = "marketplace"
  username = "marketplace_admin"
  # RDS generates the password and keeps it in Secrets Manager (AWS managed key).
  # Nobody types it, and it never appears in the code or in the Terraform state.
  manage_master_user_password = true

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.db.id]
  publicly_accessible    = false
  multi_az               = false # Single-AZ, as in the guide

  # Short-lived demo environment: quick to create and to destroy, nothing left behind.
  backup_retention_period = 0     # no automated backups
  skip_final_snapshot     = true  # no paid snapshot left after terraform destroy
  deletion_protection     = false # terraform destroy can delete it
}
