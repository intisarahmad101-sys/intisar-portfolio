terraform {
  required_version = ">= 1.6"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.14"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
  # Remote state in Azure Storage; created once by scripts/bootstrap-state.sh
  backend "azurerm" {}
}

provider "azurerm" {
  features {
    key_vault {
      purge_soft_delete_on_destroy = false
    }
  }
  subscription_id = var.subscription_id
}

locals {
  name = "${var.project}-${var.environment}"
  tags = {
    project     = var.project
    environment = var.environment
    managed_by  = "terraform"
    owner       = var.owner
  }
}

resource "random_string" "suffix" {
  length  = 5
  upper   = false
  special = false
}

resource "azurerm_resource_group" "this" {
  name     = "rg-${local.name}"
  location = var.location
  tags     = local.tags
}

module "monitoring" {
  source              = "../../modules/monitoring"
  name                = local.name
  location            = var.location
  resource_group_name = azurerm_resource_group.this.name
  alert_email         = var.alert_email
  retention_days      = var.environment == "prod" ? 90 : 30
  tags                = local.tags
}

module "network" {
  source              = "../../modules/network"
  name                = local.name
  location            = var.location
  resource_group_name = azurerm_resource_group.this.name
  address_space       = var.address_space
  tags                = local.tags
}

module "acr" {
  source              = "../../modules/acr"
  name                = "acr${replace(var.project, "-", "")}${var.environment}${random_string.suffix.result}"
  location            = var.location
  resource_group_name = azurerm_resource_group.this.name
  sku                 = var.environment == "prod" ? "Premium" : "Standard"
  tags                = local.tags
}

module "aks" {
  source                     = "../../modules/aks"
  name                       = local.name
  location                   = var.location
  resource_group_name        = azurerm_resource_group.this.name
  subnet_id                  = module.network.aks_subnet_id
  acr_id                     = module.acr.id
  log_analytics_workspace_id = module.monitoring.workspace_id
  sku_tier                   = var.environment == "prod" ? "Standard" : "Free"
  zones                      = var.environment == "prod" ? ["1", "2", "3"] : null
  admin_group_ids            = var.aks_admin_group_ids
  apps_min                   = var.environment == "prod" ? 2 : 1
  apps_max                   = var.environment == "prod" ? 10 : 3
  tags                       = local.tags
}

module "keyvault" {
  source                      = "../../modules/keyvault"
  name                        = "kv-${substr(replace(local.name, "-", ""), 0, 14)}-${random_string.suffix.result}"
  location                    = var.location
  resource_group_name         = azurerm_resource_group.this.name
  purge_protection            = var.environment == "prod"
  allowed_ips                 = var.admin_ips
  secret_reader_principal_ids = [module.aks.kubelet_object_id]
  tags                        = local.tags
}
