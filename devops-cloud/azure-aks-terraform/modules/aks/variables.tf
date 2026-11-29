variable "name" { type = string }
variable "location" { type = string }
variable "resource_group_name" { type = string }
variable "subnet_id" { type = string }
variable "acr_id" { type = string }
variable "log_analytics_workspace_id" { type = string }
variable "kubernetes_version" {
  type    = string
  default = null
}
variable "sku_tier" {
  type    = string
  default = "Free"
  validation {
    condition     = contains(["Free", "Standard", "Premium"], var.sku_tier)
    error_message = "sku_tier must be Free, Standard or Premium."
  }
}
variable "admin_group_ids" {
  type    = list(string)
  default = []
}
variable "zones" {
  type    = list(string)
  default = null
}
variable "system_vm_size" {
  type    = string
  default = "Standard_D2s_v5"
}
variable "system_min" {
  type    = number
  default = 1
}
variable "system_max" {
  type    = number
  default = 3
}
variable "apps_vm_size" {
  type    = string
  default = "Standard_D4s_v5"
}
variable "apps_min" {
  type    = number
  default = 1
}
variable "apps_max" {
  type    = number
  default = 5
}
variable "tags" {
  type    = map(string)
  default = {}
}
