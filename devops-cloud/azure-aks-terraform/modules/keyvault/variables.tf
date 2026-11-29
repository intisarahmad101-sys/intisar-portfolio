variable "name" { type = string }
variable "location" { type = string }
variable "resource_group_name" { type = string }
variable "purge_protection" {
  type    = bool
  default = true
}
variable "allowed_ips" {
  type    = list(string)
  default = []
}
variable "secret_reader_principal_ids" {
  type    = list(string)
  default = []
}
variable "tags" {
  type    = map(string)
  default = {}
}
