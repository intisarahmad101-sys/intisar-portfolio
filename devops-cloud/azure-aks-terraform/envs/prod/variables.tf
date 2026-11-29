variable "subscription_id" {
  type        = string
  description = "Azure subscription to deploy into."
}
variable "project" {
  type    = string
  default = "webplatform"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,15}$", var.project))
    error_message = "project must be 3-16 chars: lowercase letters, digits, hyphens."
  }
}
variable "environment" {
  type    = string
  default = "dev"
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment must be dev, staging or prod."
  }
}
variable "location" {
  type    = string
  default = "eastus2"
}
variable "owner" {
  type    = string
  default = "platform-team"
}
variable "alert_email" { type = string }
variable "address_space" {
  type    = string
  default = "10.20.0.0/16"
}
variable "aks_admin_group_ids" {
  type    = list(string)
  default = []
}
variable "admin_ips" {
  type        = list(string)
  default     = []
  description = "Public IPs (CIDR) allowed to reach Key Vault from outside Azure."
}
