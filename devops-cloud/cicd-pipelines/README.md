# CI/CD Pipelines

The same delivery flow written twice, for GitHub Actions and for Azure DevOps, because clients use both.

```mermaid
flowchart LR
  T[Unit tests] --> B[Docker build] --> S[Trivy scan<br/>fail on HIGH/CRITICAL] --> P[Push to ACR]
  P --> D[Helm upgrade to AKS dev] --> X[Smoke test]
  X --> A{Approval} --> PR[Helm upgrade prod]
```

| File | What it does |
|---|---|
| `github-actions/build-scan-deploy.yml` | test, build with layer cache, Trivy scan with SARIF upload to the Security tab, push to ACR, Helm deploy to AKS with automatic rollback and a smoke test |
| `github-actions/terraform-plan-apply.yml` | `fmt`/`validate`/`plan` on pull requests with the plan posted as a PR comment, `apply` on merge |
| `azure-devops/azure-pipelines.yml` | multi-stage CI, Dev, Prod with test result publishing; Prod waits for an environment approval |
| `azure-devops/templates/helm-deploy.yml` | reusable deploy template shared by both environments |

## Security choices

- **No long-lived secrets.** GitHub signs in to Azure with OIDC federated credentials (`id-token: write`); Terraform uses `ARM_USE_OIDC`. Azure DevOps uses workload-identity service connections.
- **Least-privilege tokens.** Workflow-level `permissions: contents: read`; jobs add only what they need.
- **Gate on vulnerabilities.** The image is scanned *before* it is pushed, so a vulnerable image never reaches the registry.
- **Safe rollouts.** `helm upgrade --atomic --wait` restores the previous release if pods don't become ready; `concurrency` stops two deploys racing.

## Setup

GitHub repository variables: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `ACR_NAME`, `AKS_RESOURCE_GROUP`, `AKS_NAME`, `APP_HOST`, `WORKLOAD_CLIENT_ID`, `TFSTATE_RG`, `TFSTATE_ACCOUNT`. Federated credential subject: `repo:<owner>/<repo>:environment:dev` (and `:prod`).

Azure DevOps: variable group `platform-shared` with `acrServiceConnection`, `aksServiceConnection`, `acrLoginServer`, `appHost`; environments `rag-dev` and `rag-prod` (add an approval check on `rag-prod`).
