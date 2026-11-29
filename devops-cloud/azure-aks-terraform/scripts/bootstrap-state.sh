#!/usr/bin/env bash
# Create the Azure Storage account that holds Terraform state (run once per subscription).
set -euo pipefail
LOCATION="${LOCATION:-eastus2}"
RG="${STATE_RG:-rg-tfstate}"
SA="${STATE_SA:-tfstate$(openssl rand -hex 3)}"
CONTAINER="tfstate"

az group create -n "$RG" -l "$LOCATION" -o none
az storage account create -n "$SA" -g "$RG" -l "$LOCATION" --sku Standard_ZRS \
  --min-tls-version TLS1_2 --allow-blob-public-access false -o none
az storage account blob-service-properties update -n "$SA" -g "$RG" --enable-versioning true -o none
az storage container create -n "$CONTAINER" --account-name "$SA" --auth-mode login -o none

cat <<OUT
State backend ready. Initialise an environment with:
  terraform -chdir=envs/dev init \\
    -backend-config="resource_group_name=$RG" \\
    -backend-config="storage_account_name=$SA" \\
    -backend-config="container_name=$CONTAINER" \\
    -backend-config="key=dev.tfstate" -backend-config="use_azuread_auth=true"
OUT
