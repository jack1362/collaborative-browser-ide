# Deployment guide

[Back to the project overview](../README.md)

The permanent site is self-hosted on Synology. AWS uptime monitoring and the
optional AWS frontend demo each have their own Terraform configuration and state.

## Architecture

    Browser
      |
      | HTTPS and WSS
      v
    Cloudflare
      |
      | Option A: Synology Reverse Proxy
      | Option B: Cloudflare Tunnel
      v
    127.0.0.1:18080 on the NAS
      |
      v
    Caddy container over plain HTTP
      |-- / and /assets/* --> compiled React application
      |-- /ws             --> FastAPI WebSocket service
      +-- /health         --> FastAPI health endpoint

Synology nginx or Cloudflare Tunnel terminates public TLS. Caddy is an internal
web server only: it serves the static frontend and reverse-proxies backend paths
over the private Docker network. FastAPI is not published directly on a host
port. The production Compose file binds Caddy to IPv4 loopback port 18080 by
default and never binds host ports 80 or 443.

The collaboration server stores rooms in memory. A backend restart clears room
contents. Inactive rooms expire after 24 hours by default so abandoned public
rooms cannot consume memory indefinitely.

## Test the production containers locally

Docker Engine with Docker Compose is required.

    docker compose up --build

Open http://localhost:8080. Stop the stack with:

    docker compose down

## Prepare the Synology production server

Production targets a Synology DS725+ running DSM 7.4 and Container Manager.
Synology's built-in nginx keeps exclusive ownership of host ports 80 and 443.

1. Start Container Manager from DSM Package Center.
2. Connect over SSH and verify the Docker command and Compose plugin:

       command -v docker
       docker version
       docker compose version

3. Choose a persistent deployment directory in a Synology volume or shared
   folder, such as a collab-ide directory below the NAS's Docker share. Do not
   commit the NAS path. Store it in the PRODUCTION_DEPLOY_PATH GitHub variable.
4. Create that directory once with an administrator account and make the
   deployment account its owner.
5. Add the GitHub Actions deployment public key to the deployment account's
   authorized_keys file.
6. Confirm that TCP port 18080 is unused:

       sudo ss -ltnp | grep 18080

The default binding is 127.0.0.1:18080, so the application is reachable by
Synology Reverse Proxy on the NAS but not directly from the LAN, Tailscale, or
internet. Host ports 80 and 443 remain untouched.

### Docker permission options

The deployment account must be able to run the two Docker Compose operations
used by the workflow:

    docker compose --project-directory DEPLOY_PATH -f DEPLOY_PATH/compose.yaml --env-file DEPLOY_PATH/.env pull
    docker compose --project-directory DEPLOY_PATH -f DEPLOY_PATH/compose.yaml --env-file DEPLOY_PATH/.env up -d --remove-orphans

Either grant the account Docker access using the DSM-supported approach, or use
visudo to allow only the required Compose commands through sudo. Discover and
verify the actual Docker binary path first. When sudo is required, set
PRODUCTION_DOCKER_COMMAND to a value shaped like:

    sudo -n /absolute/path/to/docker

Otherwise set it to:

    docker

Docker access is security-sensitive and is commonly equivalent to administrative
access. When using sudoers, match the complete commands above with the selected
absolute deployment path instead of allowing arbitrary Docker commands. Keep the
deployment account and SSH key dedicated to this application.

The workflow publishes images to GitHub Container Registry. After the first
deployment, make the two packages public, or sign in to GHCR once on the server
using a token limited to read:packages.

## Choose the public route

Use one of the following routes. Both preserve Synology nginx on ports 80/443.

### Option A: Synology Reverse Proxy

1. In Cloudflare DNS, create a proxied record for ide.jacklenhart.com that
   targets the same public origin used by the NAS. Do not commit the origin
   address.
2. In DSM, open Control Panel, Login Portal, Advanced, Reverse Proxy.
3. Create an HTTPS source for ide.jacklenhart.com on port 443.
4. Set the destination to HTTP, hostname 127.0.0.1, port 18080.
5. Under Custom Header, use Create, WebSocket so DSM adds the Upgrade and
   Connection headers.
6. Use HTTP/1.1 for the destination and select the certificate assigned to
   ide.jacklenhart.com.

The WebSocket custom headers are required for the /ws collaboration connection.

### Option B: Cloudflare Tunnel

Create a public hostname for ide.jacklenhart.com that routes to the internal
HTTP service. If cloudflared runs directly on the NAS, the origin is:

    http://127.0.0.1:18080

If cloudflared runs in another container, either attach it to the collab-ide
Docker network and route to http://frontend:80, or change
PRODUCTION_BIND_ADDRESS to a deliberately selected NAS interface and protect
port 18080 with the DSM firewall. Keep all tunnel tokens and credentials in
Cloudflare or encrypted secrets, never in this repository.

Only one public route should own ide.jacklenhart.com at a time.

## Configure GitHub production deployment

Create a GitHub environment named production. Add these environment secrets:

| Name | Value |
| --- | --- |
| SERVER_HOST | Server IP address or SSH hostname |
| SERVER_USER | Restricted deployment username |
| SERVER_SSH_KEY | Private key used only for deployment |
| SERVER_SSH_KNOWN_HOSTS | Verified known_hosts entry for the server |
| TS_OAUTH_CLIENT_ID | Tailscale OAuth client ID for the ephemeral CI node |
| TS_OAUTH_SECRET | Tailscale OAuth client secret |

Add these repository or environment variables:

| Name | Value |
| --- | --- |
| PRODUCTION_DOMAIN | ide.jacklenhart.com |
| PRODUCTION_DEPLOY_PATH | Persistent NAS deployment directory |
| PRODUCTION_DOCKER_COMMAND | docker or the approved sudo Docker command |
| PRODUCTION_BIND_ADDRESS | 127.0.0.1 for Synology Reverse Proxy |
| PRODUCTION_HTTP_PORT | 18080 |
| PRODUCTION_DEPLOY_ENABLED | true after the server and DNS are ready |
| PRODUCTION_ALLOWED_ORIGINS | Optional comma-separated browser origins |
| TAILSCALE_CI_TAG | A restricted tag such as tag:ci |

Create a Tailscale OAuth client authorized to mint ephemeral nodes with the CI
tag. Tailnet access rules should allow that tag to reach only the NAS SSH port.
The workflow joins the tailnet temporarily, verifies connectivity to the secret
SERVER_HOST value, and disconnects automatically when the job ends.

Do not place the NAS Tailscale address, SSH keys, OAuth credentials, Cloudflare
tokens, or Synology paths in repository files.

Do not enable production deployment until Container Manager, the deployment
directory, SSH access, Docker permissions, public route, DNS, and firewall are
ready. Once enabled, CI builds immutable frontend and backend images and
publishes them to GHCR. After CI succeeds, the production workflow streams the
Compose definition to the NAS over SSH, pulls those exact images, starts the
services on the high port, and verifies the public health endpoint. This SSH
streaming step does not require Synology's optional SCP subsystem.

To add an AWS demo hostname later, set PRODUCTION_ALLOWED_ORIGINS to both
origins, separated by a comma. For example:

    https://ide.jacklenhart.com,https://aws-ide.jacklenhart.com

## CI behavior

The CI workflow runs:

- frontend dependency installation, linting, and production build;
- backend dependency installation and pytest tests;
- production frontend and backend container builds.

Production deployment runs only after CI succeeds on main or after a manual
dispatch. The PRODUCTION_DEPLOY_ENABLED variable is an additional safety switch.

## AWS uptime monitoring

EventBridge Scheduler invokes a Python Lambda every five minutes. Lambda sends
HTTPS requests to `https://ide.jacklenhart.com/` and
`https://ide.jacklenhart.com/health`. It checks for the Collab IDE page title and
the backend's `{"status":"ok"}` response. CloudWatch records the share of
successful checks and the response time of successful requests. These checks
measure HTTP availability from one AWS Region. WebSocket collaboration is
outside their coverage.

Two consecutive failed check periods for either endpoint trigger an SNS email.
A separate alarm detects when scheduled checks stop reporting. The dashboard
also displays Lambda errors. Lambda logs are retained for 14 days.

Authenticate with an AWS CLI profile that can create the monitoring resources.
See [AWS CLI sign-in](https://docs.aws.amazon.com/signin/latest/userguide/command-line-sign-in.html).
If you sign in with a named profile, select it in your PowerShell session.

```powershell
$env:AWS_PROFILE = "your-profile"
aws sts get-caller-identity
Set-Location infra/aws-monitoring
if (-not (Test-Path terraform.tfvars)) {
    Copy-Item terraform.tfvars.example terraform.tfvars
}
```

Set `alert_email` in your local `terraform.tfvars`, which Git ignores. Keep
Terraform state and any saved plan private as they can include this address.
The default region is `us-east-1`. If the account is managed through AWS
Projects, set `aws_region` in `terraform.tfvars` to the project’s assigned
region from AWS Settings → Project → Additional Info. Review
[CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/) for your account.

```powershell
terraform init
terraform plan -out=monitoring.tfplan
terraform apply monitoring.tfplan
```

Click **Confirm subscription** in the SNS email. Run
`terraform output -raw dashboard_url` and open the resulting URL. After the
next scheduled invocation, check that the dashboard shows results for both
endpoints. To test email delivery independently of an outage, send one message
after confirming the subscription. Use the same region as the stack.

```powershell
$topic = terraform output -raw alerts_topic_arn
$region = terraform output -raw aws_region
aws sns publish --region $region --topic-arn $topic --subject "Collab IDE monitoring test" --message "The uptime alert subscription is working."
```

Production deployments run independently of this stack. To retire monitoring,
use the same AWS account, region, state, and local variable file.

```powershell
terraform plan -destroy -out=monitoring-destroy.tfplan
terraform apply monitoring-destroy.tfplan
```

## Optional AWS demo

The Terraform stack in infra/aws-demo provisions:

- a private S3 bucket;
- CloudFront with Origin Access Control;
- HTTPS and security response headers;
- an optional Route 53 hostname and ACM certificate;
- a narrowly scoped IAM role trusted through GitHub OIDC.

It does not provision a backend. Set AWS_DEMO_COLLABORATION_URL to
wss://ide.jacklenhart.com/ws if the AWS frontend should use the production
collaboration server. The AWS frontend's public origin must also appear in
PRODUCTION_ALLOWED_ORIGINS.

Install Terraform and authenticate the AWS CLI, then run:

    cd infra/aws-demo
    cp terraform.tfvars.example terraform.tfvars
    terraform init
    terraform plan
    terraform apply

Use a globally unique bucket_name in terraform.tfvars. If the AWS account already
has the GitHub Actions OIDC provider, import it into this Terraform state rather
than creating a duplicate.

Create a GitHub environment named aws-demo and copy the Terraform outputs into
these variables:

| Name | Source |
| --- | --- |
| AWS_DEMO_REGION | The aws_region value, normally us-east-1 |
| AWS_DEMO_BUCKET | bucket_name output |
| AWS_DEMO_DISTRIBUTION_ID | cloudfront_distribution_id output |
| AWS_DEMO_ROLE_ARN | github_actions_role_arn output |
| AWS_DEMO_COLLABORATION_URL | wss://ide.jacklenhart.com/ws |

Run the Deploy AWS demo workflow manually. The workflow authenticates using
short-lived GitHub OIDC credentials, builds the frontend, synchronizes it to S3,
and invalidates CloudFront.

When the AWS exercise is finished, destroy the demo resources before the trial
ends:

    cd infra/aws-demo
    terraform plan -destroy
    terraform destroy

Review the destroy plan before approving it. This affects only resources in the
AWS demo Terraform state and does not affect the production server.
