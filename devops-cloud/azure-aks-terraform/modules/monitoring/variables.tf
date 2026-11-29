variable "name" { type = string }
variable "location" { type = string }
variable "resource_group_name" { type = string }
variable "alert_email" { type = string }
variable "tags" {
  type    = map(string)
  default = {}
}
variable "retention_days" {
  type    = number
  default = 30
}
