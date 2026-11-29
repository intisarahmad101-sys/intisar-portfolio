resource "azurerm_log_analytics_workspace" "this" {
  name                = "log-${var.name}"
  location            = var.location
  resource_group_name = var.resource_group_name
  sku                 = "PerGB2018"
  retention_in_days   = var.retention_days
  tags                = var.tags
}

resource "azurerm_monitor_action_group" "ops" {
  name                = "ag-ops-${var.name}"
  resource_group_name = var.resource_group_name
  short_name          = "ops"
  tags                = var.tags

  email_receiver {
    name          = "oncall"
    email_address = var.alert_email
  }
}
