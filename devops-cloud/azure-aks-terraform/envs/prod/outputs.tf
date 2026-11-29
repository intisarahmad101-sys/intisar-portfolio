output "resource_group" { value = azurerm_resource_group.this.name }
output "aks_name" { value = module.aks.name }
output "acr_login_server" { value = module.acr.login_server }
output "key_vault_uri" { value = module.keyvault.uri }
output "get_credentials" {
  value = "az aks get-credentials -g ${azurerm_resource_group.this.name} -n ${module.aks.name}"
}
