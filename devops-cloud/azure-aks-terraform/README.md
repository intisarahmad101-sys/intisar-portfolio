# Azure AKS platform with Terraform

Production-style Azure Kubernetes platform: private networking, AKS with Entra ID RBAC and workload identity, a container registry the cluster pulls from without passwords, Key Vault with RBAC, and Log Analytics monitoring. One module set, two environments (dev and prod) that differ only in variables.

```mermaid
flowchart TB
  subgraph RG[Resource group]
    subgraph VNET[VNet 10.20.0.0/16]
      SNA[snet-aks + NSG]
      SNP[snet-pe private endpoints]
    end
    AKS[AKS<br/>system + apps node pools<br/>Azure CNI overlay, Cilium]
    ACR[(Container Registry)]
    KV[(Key Vault<br/>RBAC, network ACLs)]
    LAW[(Log Analytics)]
    AG[Action group: on-call email]
  end
  AKS --- SNA
  AKS -- AcrPull via kubelet identity --> ACR
  AKS -- CSI secrets provider --> KV
  AKS -- Container Insights --> LAW
  LAW --> AG
```

## Design decisions

| Decision | Why |
|---|---|
| `local_account_disabled` + Azure RBAC | No shared admin kubeconfig; access is Entra ID groups only |
| Workload identity + OIDC issuer | Pods get Azure access without stored secrets |
| AcrPull role on the kubelet identity, `admin_enabled = false` on ACR | No registry passwords anywhere |
| Azure CNI overlay with Cilium | Pod IPs don't consume VNet space; network policies enforced by eBPF |
| Separate system and apps node pools, both autoscaling | System pods are isolated from application load |
| Key Vault with RBAC and `default_action = Deny` | Least privilege; only the cluster identity reads secrets |
| Variable validation | Bad CIDRs, names or SKUs fail at `plan`, with a message saying what is allowed |
| Prod differs by variables only | Zones 1-3, Standard tier, Premium private ACR, purge protection, 90-day logs |

## Use

```bash
./scripts/bootstrap-state.sh                      # once: storage account for remote state
terraform -chdir=envs/dev init -backend-config=...  # values printed by the script
terraform -chdir=envs/dev plan -var-file=dev.tfvars -var subscription_id=$ARM_SUBSCRIPTION_ID
terraform -chdir=envs/dev apply -var-file=dev.tfvars -var subscription_id=$ARM_SUBSCRIPTION_ID
```

CI (`.github/workflows/ci.yml` at the repository root) runs `terraform fmt -check` and `terraform validate` for both environments on every push.
