# Kubernetes Helm Platform

A hardened Helm chart for running a stateless web API on Kubernetes. It is the deploy target for the [RAG assistant](../../ai-engineering/rag-knowledge-assistant) running on the [AKS cluster](../azure-aks-terraform).

```mermaid
flowchart LR
  U[Client] -->|HTTPS| ING[ingress-nginx]
  CM[cert-manager<br/>Let's Encrypt] -. TLS secret .-> ING
  ING --> SVC[Service] --> P1[Pod] & P2[Pod]
  HPA[HPA 2-20] -. scales .-> P1
  KV[Azure Key Vault] -->|CSI driver + workload identity| P1
```

## What the chart ships

| Resource | Why |
|---|---|
| Deployment | `maxUnavailable: 0` rolling updates, zone spread, config checksum triggers a restart on change |
| Pod security | non-root uid 10001, read-only root FS, all capabilities dropped, `RuntimeDefault` seccomp, no SA token mounted |
| Service + Ingress | TLS from cert-manager, forced HTTPS redirect, 10 MB body limit |
| HPA (autoscaling/v2) | CPU target with a 5-minute scale-down window so traffic spikes don't cause flapping |
| PodDisruptionBudget | node upgrades never take the API fully down |
| NetworkPolicy | default deny; only ingress-nginx can reach the pod; egress limited to DNS and public 443 |
| SecretProviderClass | Key Vault secrets synced into a Kubernetes secret through workload identity (no secrets in values files) |

## Install

```bash
./cluster/install-addons.sh                      # ingress-nginx, cert-manager, ClusterIssuer
helm upgrade --install rag charts/webapp -n rag --create-namespace \
  --set image.tag=1.0.0 --set ingress.host=api.yourdomain.com

# production values: 3-20 replicas, Key Vault secrets
helm upgrade --install rag charts/webapp -n rag -f charts/webapp/values-prod.yaml \
  --set serviceAccount.workloadIdentityClientId=<managed-identity-client-id>
```

## Checks

```bash
helm lint charts/webapp
helm lint charts/webapp -f charts/webapp/values-prod.yaml --set serviceAccount.workloadIdentityClientId=x
helm template demo charts/webapp | kubectl apply --dry-run=client -f -
```

The root CI runs `helm lint` on every push.
