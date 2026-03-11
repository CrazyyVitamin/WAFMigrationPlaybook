import { useState } from "react";

// ─────────────────────────────────────────────────────────────
// ALL MIGRATION DATA (8 paths)
// ─────────────────────────────────────────────────────────────
const migrations = {

    // ── 1. AWS → Azure ──────────────────────────────────────────
    "aws-to-azure": {
        label: "AWS WAF → Azure WAF",
        from: "AWS", to: "Azure",
        fromColor: "#FF9900", toColor: "#0078D4",
        phases: [
            {
                id: 1, name: "Discovery & Audit", duration: "Week 1–2", icon: "🔍",
                tasks: [
                    { id: "t1", text: "Export all existing AWS Web ACLs and rule groups", cmd: `aws wafv2 list-web-acls --scope REGIONAL > webacls.json\naws wafv2 get-web-acl --name <name> --scope REGIONAL --id <id> > acl-detail.json` },
                    { id: "t2", text: "Document all ALB/CloudFront WAF associations", cmd: `aws wafv2 list-resources-for-web-acl --web-acl-arn <arn>` },
                    { id: "t3", text: "Export WAF logs from CloudWatch/S3 (last 30 days)", cmd: `aws logs export-task --log-group-name aws-waf-logs-prod --from <epoch> --to <epoch> --destination <s3-bucket>` },
                    { id: "t4", text: "Document all custom rules, IP sets, regex patterns", cmd: `aws wafv2 list-ip-sets --scope REGIONAL > ipsets.json\naws wafv2 list-regex-pattern-sets --scope REGIONAL > regexsets.json` },
                    { id: "t5", text: "Identify false positive patterns from logs", cmd: `fields httpRequest.uri, httpRequest.clientIp, action\n| filter action='BLOCK'\n| stats count() by httpRequest.uri` },
                ]
            },
            {
                id: 2, name: "Rule Mapping", duration: "Week 2–3", icon: "🗺️",
                tasks: [
                    { id: "t6", text: "Map AWS Managed Rules → Azure OWASP CRS equivalents", cmd: `# AWSManagedRulesCommonRuleSet → Azure OWASP 3.2 CRS\n# AWSManagedRulesSQLiRuleSet   → Azure OWASP SQLi rules\n# AWSManagedRulesKnownBadInputs → Azure custom rules` },
                    { id: "t7", text: "Translate custom rate-limit rules to Azure custom rules", cmd: `# AWS: 2000 req/5min per IP\n# Azure: RateLimitRule { rate_limit_threshold=2000, rate_limit_duration=FiveMins }` },
                    { id: "t8", text: "Convert IP sets to Azure named IP lists", cmd: `aws wafv2 get-ip-set --name blocked-ips --scope REGIONAL --id <id>\n\nresource "azurerm_web_application_firewall_policy" "main" {\n  custom_rules { match_conditions { match_values = ["1.2.3.4"] } }\n}` },
                    { id: "t9", text: "Map regex pattern sets to Azure regex conditions", cmd: "" },
                    { id: "t10", text: "Document all rule priority mappings in migration register", cmd: "" },
                ]
            },
            {
                id: 3, name: "Azure WAF Setup", duration: "Week 3–4", icon: "⚙️",
                tasks: [
                    { id: "t11", text: "Create Azure Resource Group and App Gateway (WAF_v2 SKU)", cmd: `az group create --name prod-waf-rg --location eastus\naz network application-gateway create \\\n  --name prod-app-gw --resource-group prod-waf-rg --sku WAF_v2 --capacity 2` },
                    { id: "t12", text: "Create WAF Policy with OWASP 3.2 in Detection mode", cmd: `resource "azurerm_web_application_firewall_policy" "main" {\n  managed_rules { managed_rule_set { type="OWASP" version="3.2" } }\n  policy_settings { mode = "Detection" }\n}` },
                    { id: "t13", text: "Migrate custom rules (IP blocks, rate limits, regex)", cmd: `resource "azurerm_web_application_firewall_policy" "main" {\n  custom_rules {\n    name="BlockBadIPs" priority=1 rule_type="MatchRule" action="Block"\n    match_conditions {\n      match_variables { variable_name="RemoteAddr" }\n      operator="IPMatch"\n      match_values=["1.2.3.4","5.6.7.8"]\n    }\n  }\n}` },
                    { id: "t14", text: "Configure Log Analytics workspace for WAF logs", cmd: `az monitor diagnostic-settings create \\\n  --name waf-diag --resource <app-gw-id> \\\n  --workspace <log-analytics-id> \\\n  --logs '[{"category":"ApplicationGatewayFirewallLog","enabled":true}]'` },
                    { id: "t15", text: "Set up Azure Monitor alerts for blocked requests", cmd: "" },
                ]
            },
            {
                id: 4, name: "Parallel Run & Testing", duration: "Week 4–5", icon: "🧪",
                tasks: [
                    { id: "t16", text: "Route 5% traffic to Azure WAF via Traffic Manager / DNS", cmd: `az network traffic-manager endpoint create \\\n  --name azure-waf-ep --profile-name prod-tm \\\n  --type externalEndpoints --weight 5 \\\n  --target prod-azure.eastus.cloudapp.azure.com` },
                    { id: "t17", text: "Run OWASP ZAP / Burp Suite scan against Azure WAF", cmd: `zap-cli quick-scan --self-contained https://prod-azure.example.com` },
                    { id: "t18", text: "Compare block/allow decisions between AWS and Azure WAF", cmd: `az monitor log-analytics query --workspace <id> \\\n  --analytics-query "AzureDiagnostics | where ResourceType=='APPLICATIONGATEWAYS' | where OperationName=='ApplicationGatewayFirewall'"` },
                    { id: "t19", text: "Validate false positive parity — tune Azure rules", cmd: "" },
                    { id: "t20", text: "Load test with k6 / Artillery to validate throughput", cmd: `k6 run --vus 500 --duration 60s loadtest.js` },
                ]
            },
            {
                id: 5, name: "Cutover & Decommission", duration: "Week 5–6", icon: "🚀",
                tasks: [
                    { id: "t21", text: "Switch Azure WAF from Detection → Prevention mode", cmd: `az network application-gateway waf-policy policy-setting update \\\n  --policy-name prod-waf-policy --resource-group prod-waf-rg --mode Prevention` },
                    { id: "t22", text: "Shift 100% traffic to Azure WAF endpoint", cmd: `az network traffic-manager endpoint update --name azure-waf-ep --weight 100\naz network traffic-manager endpoint update --name aws-waf-ep --weight 0` },
                    { id: "t23", text: "Monitor Azure WAF for 48 hours post-cutover", cmd: `az monitor log-analytics query --analytics-query "AzureDiagnostics | where TimeGenerated > ago(1h) | summarize count() by bin(TimeGenerated,5m)"` },
                    { id: "t24", text: "Decommission AWS Web ACL and associated resources", cmd: `aws wafv2 disassociate-web-acl --resource-arn <alb-arn>\naws wafv2 delete-web-acl --name prod-web-acl --scope REGIONAL --id <id> --lock-token <token>` },
                    { id: "t25", text: "Archive AWS WAF config and document lessons learned", cmd: "" },
                ]
            }
        ],
        ruleMapping: [
            { from: "AWSManagedRulesCommonRuleSet", to: "OWASP CRS 3.2 (Core Rules)", status: "direct" },
            { from: "AWSManagedRulesSQLiRuleSet", to: "OWASP CRS SQLi Rules", status: "direct" },
            { from: "AWSManagedRulesKnownBadInputsRuleSet", to: "Custom + Bot Manager Rules", status: "partial" },
            { from: "AWSManagedRulesBotControlRuleSet", to: "Microsoft_BotManagerRuleSet 1.0", status: "direct" },
            { from: "Rate-based rule (per IP)", to: "Custom RateLimitRule", status: "direct" },
            { from: "IP Set (blocked IPs)", to: "Custom MatchRule - IPMatch", status: "manual" },
            { from: "Regex Pattern Set", to: "Custom MatchRule - Regex", status: "manual" },
            { from: "Geo Match Statement", to: "Custom MatchRule - GeoMatch", status: "direct" },
        ]
    },

    // ── 2. AWS → GCP ────────────────────────────────────────────
    "aws-to-gcp": {
        label: "AWS WAF → GCP Cloud Armor",
        from: "AWS", to: "GCP",
        fromColor: "#FF9900", toColor: "#4285F4",
        phases: [
            {
                id: 1, name: "Discovery & Audit", duration: "Week 1–2", icon: "🔍",
                tasks: [
                    { id: "ag1", text: "Export all AWS Web ACLs, rule groups and IP sets", cmd: `aws wafv2 list-web-acls --scope REGIONAL > webacls.json\naws wafv2 list-ip-sets --scope REGIONAL > ipsets.json\naws wafv2 list-regex-pattern-sets --scope REGIONAL > regexsets.json` },
                    { id: "ag2", text: "Document all ALB / CloudFront WAF associations", cmd: `aws wafv2 list-resources-for-web-acl --web-acl-arn <arn>` },
                    { id: "ag3", text: "Pull 30-day WAF logs from S3 / CloudWatch", cmd: `aws logs filter-log-events --log-group-name aws-waf-logs-prod \\\n  --start-time <epoch> --end-time <epoch> > waf-logs.json` },
                    { id: "ag4", text: "Identify top blocked IPs, URIs, attack types from logs", cmd: `fields httpRequest.uri, httpRequest.clientIp, terminatingRuleId\n| filter action='BLOCK'\n| stats count() by terminatingRuleId\n| sort count desc` },
                    { id: "ag5", text: "Inventory GCP project, enable required APIs", cmd: `gcloud services enable compute.googleapis.com\ngcloud services enable logging.googleapis.com\ngcloud services enable monitoring.googleapis.com` },
                ]
            },
            {
                id: 2, name: "Rule Mapping", duration: "Week 2–3", icon: "🗺️",
                tasks: [
                    { id: "ag6", text: "Map AWS Managed Common RuleSet → GCP preconfigured expressions", cmd: `# AWSManagedRulesCommonRuleSet\n# → evaluatePreconfiguredExpr('xss-v33-stable')\n# → evaluatePreconfiguredExpr('sqli-v33-stable')\n# → evaluatePreconfiguredExpr('rce-v33-stable')` },
                    { id: "ag7", text: "Map AWS rate-based rules → GCP throttle action", cmd: `rate_limit_options {\n  conform_action = "allow"\n  exceed_action  = "deny(429)"\n  enforce_on_key = "IP"\n  rate_limit_threshold { count=2000; interval_sec=300 }\n}` },
                    { id: "ag8", text: "Convert AWS IP sets → GCP SRC_IPS_V1 match rules", cmd: `aws wafv2 get-ip-set --name blocked-ips --scope REGIONAL --id <id>\n\nrule {\n  action="deny(403)" priority=100\n  match { versioned_expr="SRC_IPS_V1"\n    config { src_ip_ranges=["1.2.3.4/32"] } }\n}` },
                    { id: "ag9", text: "Map geo-blocking rules to GCP origin.region_code expressions", cmd: `expression = "origin.region_code == 'CN' || origin.region_code == 'RU'"` },
                    { id: "ag10", text: "Document full rule mapping register", cmd: "" },
                ]
            },
            {
                id: 3, name: "GCP Cloud Armor Setup", duration: "Week 3–4", icon: "⚙️",
                tasks: [
                    { id: "ag11", text: "Create GCP security policy with OWASP preconfigured rules", cmd: `resource "google_compute_security_policy" "waf" {\n  name = "prod-waf-policy"\n  rule { action="deny(403)" priority=1000\n    match { expr { expression="evaluatePreconfiguredExpr('sqli-v33-stable')" } } }\n  rule { action="deny(403)" priority=1001\n    match { expr { expression="evaluatePreconfiguredExpr('xss-v33-stable')" } } }\n  rule { action="deny(403)" priority=1002\n    match { expr { expression="evaluatePreconfiguredExpr('rce-v33-stable')" } } }\n}` },
                    { id: "ag12", text: "Enable Adaptive Protection (ML-based DDoS detection)", cmd: `adaptive_protection_config {\n  layer_7_ddos_defense_config { enable=true; rule_visibility="STANDARD" }\n}` },
                    { id: "ag13", text: "Attach security policy to GCP backend service (Load Balancer)", cmd: `resource "google_compute_backend_service" "web" {\n  security_policy = google_compute_security_policy.waf.id\n}` },
                    { id: "ag14", text: "Enable Cloud Armor logging to Cloud Logging", cmd: `log_config { enable=true; metadata="INCLUDE_ALL_HEADERS" }\n\ngcloud logging read 'resource.type="http_load_balancer"' --limit 100` },
                    { id: "ag15", text: "Create Cloud Monitoring alerting policy for block spikes", cmd: `gcloud alpha monitoring policies create --policy-from-file=waf-alert-policy.json` },
                ]
            },
            {
                id: 4, name: "Parallel Run & Testing", duration: "Week 4–5", icon: "🧪",
                tasks: [
                    { id: "ag16", text: "Route 10% traffic to GCP via Cloud DNS weighted routing", cmd: `gcloud dns record-sets create prod.example.com \\\n  --zone=prod-zone --type=A --ttl=60 \\\n  --routing-policy-type=WRR \\\n  --routing-policy-data="10=gcp-lb-ip;90=aws-alb-ip"` },
                    { id: "ag17", text: "Run ZAP / Burp Suite scan against GCP Cloud Armor endpoint", cmd: `zap-cli quick-scan --self-contained https://prod-gcp.example.com` },
                    { id: "ag18", text: "Validate SQLi / XSS / LFI attacks are blocked", cmd: `curl "https://prod-gcp.example.com/search?q=1'+OR+'1'='1"  # Expect 403\ncurl "https://prod-gcp.example.com/?q=<script>alert(1)</script>"  # Expect 403` },
                    { id: "ag19", text: "Compare block decisions between AWS WAF and Cloud Armor logs", cmd: `gcloud logging read \\\n  'resource.type="http_load_balancer" AND jsonPayload.enforcedSecurityPolicy.outcome="DENY"' \\\n  --limit=200 --format=json` },
                    { id: "ag20", text: "Load test GCP endpoint with k6 to validate throughput", cmd: `k6 run --vus 1000 --duration 120s loadtest.js` },
                ]
            },
            {
                id: 5, name: "Cutover & Decommission", duration: "Week 5–6", icon: "🚀",
                tasks: [
                    { id: "ag21", text: "Shift 100% DNS traffic to GCP Load Balancer", cmd: `gcloud dns record-sets update prod.example.com \\\n  --zone=prod-zone --type=A \\\n  --routing-policy-data="100=gcp-lb-ip;0=aws-alb-ip"` },
                    { id: "ag22", text: "Monitor Cloud Armor for 48 hours — watch block rates", cmd: `gcloud logging read \\\n  'resource.type="http_load_balancer" AND jsonPayload.enforcedSecurityPolicy.outcome="DENY"' \\\n  --freshness=1h --format=json | jq length` },
                    { id: "ag23", text: "Decommission AWS WAF — disassociate from ALB then delete", cmd: `aws wafv2 disassociate-web-acl --resource-arn <alb-arn>\naws wafv2 delete-web-acl --name prod-web-acl --scope REGIONAL --id <id> --lock-token <token>` },
                    { id: "ag24", text: "Archive Terraform state and WAF config to GCS bucket", cmd: `gsutil cp terraform.tfstate gs://prod-tf-state/waf/\ngsutil cp waf-policy.tf gs://prod-tf-state/waf/` },
                    { id: "ag25", text: "Document lessons learned and update runbooks", cmd: "" },
                ]
            }
        ],
        ruleMapping: [
            { from: "AWSManagedRulesCommonRuleSet", to: "sqli/xss/rce/lfi preconfiguredExpr", status: "direct" },
            { from: "AWSManagedRulesSQLiRuleSet", to: "evaluatePreconfiguredExpr('sqli-v33-stable')", status: "direct" },
            { from: "AWSManagedRulesKnownBadInputsRuleSet", to: "evaluatePreconfiguredExpr('rce-v33-stable')", status: "partial" },
            { from: "AWSManagedRulesBotControlRuleSet", to: "Adaptive Protection + reCAPTCHA action", status: "partial" },
            { from: "Rate-based rule (per IP)", to: "throttle action + rate_limit_options", status: "direct" },
            { from: "IP Set block rule", to: "SRC_IPS_V1 deny rule", status: "direct" },
            { from: "Geo Match Statement", to: "origin.region_code expression", status: "direct" },
            { from: "Regex Pattern Set", to: "Custom CEL expression (request.path.matches)", status: "manual" },
        ]
    },

    // ── 3. Azure → AWS ──────────────────────────────────────────
    "azure-to-aws": {
        label: "Azure WAF → AWS WAFv2",
        from: "Azure", to: "AWS",
        fromColor: "#0078D4", toColor: "#FF9900",
        phases: [
            {
                id: 1, name: "Discovery & Audit", duration: "Week 1–2", icon: "🔍",
                tasks: [
                    { id: "aa1", text: "Export Azure WAF policies and custom rules", cmd: `az network application-gateway waf-policy list \\\n  --resource-group prod-rg > waf-policies.json\naz network application-gateway waf-policy show \\\n  --name prod-waf-policy --resource-group prod-rg > policy-detail.json` },
                    { id: "aa2", text: "Export all App Gateway / Front Door WAF associations", cmd: `az network application-gateway list --resource-group prod-rg\naz afd endpoint list --profile-name prod-fd --resource-group prod-rg` },
                    { id: "aa3", text: "Extract WAF logs from Log Analytics workspace (30 days)", cmd: `az monitor log-analytics query --workspace <id> \\\n  --analytics-query "AzureDiagnostics | where ResourceType=='APPLICATIONGATEWAYS' | where TimeGenerated > ago(30d)"` },
                    { id: "aa4", text: "Document disabled OWASP CRS rules (exclusions)", cmd: `az network application-gateway waf-policy managed-rule exclusion list \\\n  --policy-name prod-waf-policy --resource-group prod-rg` },
                    { id: "aa5", text: "Confirm AWS account, VPC, ALB prerequisites exist", cmd: `aws ec2 describe-vpcs\naws elbv2 describe-load-balancers` },
                ]
            },
            {
                id: 2, name: "Rule Mapping", duration: "Week 2–3", icon: "🗺️",
                tasks: [
                    { id: "aa6", text: "Map Azure OWASP CRS 3.2 → AWS AWSManagedRulesCommonRuleSet", cmd: `# Azure OWASP CRS 3.2 → AWS Managed Rules:\n# OWASP SQLi rules → AWSManagedRulesSQLiRuleSet\n# OWASP XSS rules  → AWSManagedRulesCommonRuleSet\n# OWASP LFI rules  → AWSManagedRulesCommonRuleSet` },
                    { id: "aa7", text: "Translate Azure custom RateLimitRule → AWS rate-based rule", cmd: `# Azure: rate_limit_threshold=2000, FiveMins\nstatement {\n  rate_based_statement {\n    limit=2000; aggregate_key_type="IP"\n  }\n}` },
                    { id: "aa8", text: "Convert Azure custom MatchRules (IP) → AWS IP sets", cmd: `aws wafv2 create-ip-set \\\n  --name blocked-ips --scope REGIONAL \\\n  --ip-address-version IPV4 \\\n  --addresses "1.2.3.4/32" "5.6.7.8/32"` },
                    { id: "aa9", text: "Convert Azure GeoMatch rules → AWS Geo match statement", cmd: `statement {\n  geo_match_statement { country_codes=["CN","RU","KP"] }\n}` },
                    { id: "aa10", text: "Document Azure Bot Manager rule equivalents in AWS", cmd: `# Azure Microsoft_BotManagerRuleSet\n# → AWS AWSManagedRulesBotControlRuleSet (paid add-on)\n# or custom User-Agent byte match rules` },
                ]
            },
            {
                id: 3, name: "AWS WAF Setup", duration: "Week 3–4", icon: "⚙️",
                tasks: [
                    { id: "aa11", text: "Create AWS Web ACL with managed rule groups", cmd: `resource "aws_wafv2_web_acl" "main" {\n  name="prod-web-acl" scope="REGIONAL"\n  default_action { allow {} }\n  rule {\n    name="CommonRuleSet" priority=1\n    override_action { none {} }\n    statement {\n      managed_rule_group_statement {\n        name="AWSManagedRulesCommonRuleSet" vendor_name="AWS"\n      }\n    }\n  }\n}` },
                    { id: "aa12", text: "Migrate Azure custom rules to AWS custom rule statements", cmd: `rule {\n  name="BlockBadIPs" priority=10\n  action { block {} }\n  statement {\n    ip_set_reference_statement { arn=aws_wafv2_ip_set.blocked.arn }\n  }\n}` },
                    { id: "aa13", text: "Associate Web ACL with ALB", cmd: `resource "aws_wafv2_web_acl_association" "alb" {\n  resource_arn=aws_lb.main.arn\n  web_acl_arn=aws_wafv2_web_acl.main.arn\n}` },
                    { id: "aa14", text: "Configure WAF logging to Kinesis Firehose → S3", cmd: `resource "aws_wafv2_web_acl_logging_configuration" "main" {\n  log_destination_configs=[aws_kinesis_firehose_delivery_stream.waf.arn]\n  resource_arn=aws_wafv2_web_acl.main.arn\n}` },
                    { id: "aa15", text: "Set up CloudWatch alarms for blocked request spikes", cmd: `aws cloudwatch put-metric-alarm \\\n  --alarm-name WAF-BlockSpike --metric-name BlockedRequests \\\n  --namespace AWS/WAFV2 --threshold 1000 \\\n  --period 300 --alarm-actions <sns-arn>` },
                ]
            },
            {
                id: 4, name: "Parallel Run & Testing", duration: "Week 4–5", icon: "🧪",
                tasks: [
                    { id: "aa16", text: "Route 10% traffic to AWS ALB via Azure Traffic Manager", cmd: `az network traffic-manager endpoint create \\\n  --name aws-endpoint --profile-name prod-tm \\\n  --type externalEndpoints --weight 10 \\\n  --target prod-aws.us-east-1.elb.amazonaws.com` },
                    { id: "aa17", text: "Run Burp Suite / ZAP scans against AWS WAF endpoint", cmd: `zap-cli quick-scan --self-contained https://prod-aws.example.com` },
                    { id: "aa18", text: "Verify SQLi / XSS / RFI payloads are blocked by AWS WAF", cmd: `curl "https://prod-aws.example.com/?id=1 UNION SELECT 1,2,3--"  # Expect 403\ncurl -H "X-Forwarded-For: <script>" https://prod-aws.example.com/  # Expect 403` },
                    { id: "aa19", text: "Compare false positive rate between Azure and AWS WAF", cmd: `aws cloudwatch get-metric-statistics \\\n  --namespace AWS/WAFV2 --metric-name BlockedRequests \\\n  --start-time 2024-01-01T00:00:00Z --end-time 2024-01-02T00:00:00Z \\\n  --period 3600 --statistics Sum` },
                    { id: "aa20", text: "Tune AWS WAF rules to reduce false positives", cmd: `rule {\n  name="AllowGoodBots" priority=0\n  action { allow {} }\n  statement {\n    byte_match_statement {\n      search_string="Googlebot"\n      field_to_match { single_header { name="user-agent" } }\n      positional_constraint="CONTAINS"\n    }\n  }\n}` },
                ]
            },
            {
                id: 5, name: "Cutover & Decommission", duration: "Week 5–6", icon: "🚀",
                tasks: [
                    { id: "aa21", text: "Shift 100% DNS/Traffic Manager weight to AWS endpoint", cmd: `az network traffic-manager endpoint update --name aws-endpoint --weight 100\naz network traffic-manager endpoint update --name azure-endpoint --weight 0` },
                    { id: "aa22", text: "Monitor AWS WAF CloudWatch dashboards for 48 hours", cmd: `aws cloudwatch get-metric-statistics \\\n  --namespace AWS/WAFV2 --metric-name BlockedRequests \\\n  --period 300 --statistics Sum \\\n  --start-time $(date -u -d '1 hour ago' +%Y-%m-%dT%H:%M:%SZ) \\\n  --end-time $(date -u +%Y-%m-%dT%H:%M:%SZ)` },
                    { id: "aa23", text: "Delete Azure WAF policy and App Gateway WAF config", cmd: `az network application-gateway waf-policy delete \\\n  --name prod-waf-policy --resource-group prod-rg` },
                    { id: "aa24", text: "Archive Azure WAF config to Azure Blob Storage", cmd: `az storage blob upload \\\n  --account-name prodarchive --container-name waf-archive \\\n  --name policy-detail.json --file policy-detail.json` },
                    { id: "aa25", text: "Update CMDB, runbooks, and team documentation", cmd: "" },
                ]
            }
        ],
        ruleMapping: [
            { from: "OWASP CRS 3.2 (Core Rules)", to: "AWSManagedRulesCommonRuleSet", status: "direct" },
            { from: "OWASP CRS SQLi Rules", to: "AWSManagedRulesSQLiRuleSet", status: "direct" },
            { from: "Microsoft_BotManagerRuleSet", to: "AWSManagedRulesBotControlRuleSet", status: "partial" },
            { from: "Custom RateLimitRule", to: "Rate-based rule statement", status: "direct" },
            { from: "Custom MatchRule (IP)", to: "IP Set reference statement", status: "direct" },
            { from: "Custom MatchRule (Geo)", to: "Geo match statement", status: "direct" },
            { from: "Custom MatchRule (Regex)", to: "Regex pattern set statement", status: "manual" },
            { from: "OWASP CRS exclusions", to: "Rule group override (COUNT)", status: "manual" },
        ]
    },

    // ── 4. Azure → GCP ──────────────────────────────────────────
    "azure-to-gcp": {
        label: "Azure WAF → GCP Cloud Armor",
        from: "Azure", to: "GCP",
        fromColor: "#0078D4", toColor: "#4285F4",
        phases: [
            {
                id: 1, name: "Discovery & Audit", duration: "Week 1–2", icon: "🔍",
                tasks: [
                    { id: "agp1", text: "Export Azure WAF policies, custom rules, and exclusions", cmd: `az network application-gateway waf-policy show \\\n  --name prod-waf-policy --resource-group prod-rg > policy.json` },
                    { id: "agp2", text: "Pull Azure WAF logs from Log Analytics (30 days)", cmd: `az monitor log-analytics query --workspace <id> \\\n  --analytics-query "AzureDiagnostics | where OperationName=='ApplicationGatewayFirewall' | where TimeGenerated > ago(30d)"` },
                    { id: "agp3", text: "Inventory GCP project and enable Compute/Logging APIs", cmd: `gcloud services enable compute.googleapis.com logging.googleapis.com` },
                    { id: "agp4", text: "Identify top attack patterns from Azure WAF logs", cmd: `az monitor log-analytics query --workspace <id> \\\n  --analytics-query "AzureDiagnostics | summarize count() by ruleId_s | order by count_ desc"` },
                    { id: "agp5", text: "Map Azure App Gateway backends to GCP backend services", cmd: "" },
                ]
            },
            {
                id: 2, name: "Rule Mapping", duration: "Week 2–3", icon: "🗺️",
                tasks: [
                    { id: "agp6", text: "Map Azure OWASP CRS → GCP preconfigured WAF expressions", cmd: `# Azure OWASP SQLi → evaluatePreconfiguredExpr('sqli-v33-stable')\n# Azure OWASP XSS  → evaluatePreconfiguredExpr('xss-v33-stable')\n# Azure OWASP RFI  → evaluatePreconfiguredExpr('rfi-v33-stable')` },
                    { id: "agp7", text: "Convert Azure rate-limit rules → GCP throttle + rate_limit_options", cmd: `rate_limit_options {\n  conform_action="allow" exceed_action="deny(429)"\n  enforce_on_key="IP"\n  rate_limit_threshold { count=2000; interval_sec=300 }\n}` },
                    { id: "agp8", text: "Convert Azure IP MatchRules → GCP SRC_IPS_V1 deny rules", cmd: `rule {\n  action="deny(403)" priority=100\n  match {\n    versioned_expr="SRC_IPS_V1"\n    config { src_ip_ranges=["1.2.3.4/32"] }\n  }\n}` },
                    { id: "agp9", text: "Convert Azure GeoMatch → GCP origin.region_code expression", cmd: `expression = "origin.region_code == 'CN' || origin.region_code == 'RU'"` },
                    { id: "agp10", text: "Document Azure Bot Manager equivalent in Cloud Armor", cmd: `# Azure Microsoft_BotManagerRuleSet\n# → GCP Adaptive Protection + reCAPTCHA integration\nadaptive_protection_config {\n  layer_7_ddos_defense_config { enable=true }\n}` },
                ]
            },
            {
                id: 3, name: "GCP Cloud Armor Setup", duration: "Week 3–4", icon: "⚙️",
                tasks: [
                    { id: "agp11", text: "Create Cloud Armor security policy (Terraform)", cmd: `resource "google_compute_security_policy" "waf" {\n  name="prod-waf-policy"\n  rule { action="deny(403)" priority=1000\n    match { expr { expression="evaluatePreconfiguredExpr('sqli-v33-stable')" } } }\n  rule { action="deny(403)" priority=1001\n    match { expr { expression="evaluatePreconfiguredExpr('xss-v33-stable')" } } }\n}` },
                    { id: "agp12", text: "Enable Adaptive Protection for DDoS layer-7 defense", cmd: `adaptive_protection_config {\n  layer_7_ddos_defense_config { enable=true; rule_visibility="STANDARD" }\n}` },
                    { id: "agp13", text: "Attach security policy to GCP HTTPS Load Balancer backend", cmd: `resource "google_compute_backend_service" "web" {\n  security_policy=google_compute_security_policy.waf.id\n}` },
                    { id: "agp14", text: "Configure Cloud Logging export for WAF audit trail", cmd: `log_config { enable=true; metadata="INCLUDE_ALL_HEADERS" }` },
                    { id: "agp15", text: "Create Cloud Monitoring alert for anomalous block rates", cmd: `gcloud alpha monitoring policies create --policy-from-file=alert.json` },
                ]
            },
            {
                id: 4, name: "Parallel Run & Testing", duration: "Week 4–5", icon: "🧪",
                tasks: [
                    { id: "agp16", text: "Route 10% traffic to GCP via Azure Traffic Manager", cmd: `az network traffic-manager endpoint create \\\n  --name gcp-ep --profile-name prod-tm \\\n  --type externalEndpoints --weight 10 --target gcp-lb-ip.example.com` },
                    { id: "agp17", text: "Run OWASP ZAP scan against Cloud Armor endpoint", cmd: `zap-cli quick-scan --self-contained https://prod-gcp.example.com` },
                    { id: "agp18", text: "Validate attack payloads are blocked on GCP", cmd: `curl "https://prod-gcp.example.com/?q=1 UNION SELECT 1--"  # Expect 403\ncurl "https://prod-gcp.example.com/?q=<img src=x onerror=alert(1)>"  # Expect 403` },
                    { id: "agp19", text: "Compare false positive parity between Azure and GCP WAF", cmd: `gcloud logging read 'jsonPayload.enforcedSecurityPolicy.outcome="DENY"' --limit=500` },
                    { id: "agp20", text: "Load test GCP endpoint — validate latency and throughput", cmd: `k6 run --vus 500 --duration 60s loadtest.js` },
                ]
            },
            {
                id: 5, name: "Cutover & Decommission", duration: "Week 5–6", icon: "🚀",
                tasks: [
                    { id: "agp21", text: "Shift 100% traffic to GCP Cloud Armor endpoint", cmd: `az network traffic-manager endpoint update --name gcp-ep --weight 100\naz network traffic-manager endpoint update --name azure-ep --weight 0` },
                    { id: "agp22", text: "Monitor Cloud Armor 48 hours post-cutover", cmd: `gcloud logging read 'resource.type="http_load_balancer"' --freshness=1h` },
                    { id: "agp23", text: "Delete Azure WAF policy and App Gateway", cmd: `az network application-gateway waf-policy delete \\\n  --name prod-waf-policy --resource-group prod-rg` },
                    { id: "agp24", text: "Archive all configs to GCS and update documentation", cmd: `gsutil cp policy.json gs://prod-archive/waf/azure-old-config/` },
                    { id: "agp25", text: "Conduct post-migration review and update team runbooks", cmd: "" },
                ]
            }
        ],
        ruleMapping: [
            { from: "OWASP CRS 3.2 SQLi", to: "evaluatePreconfiguredExpr('sqli-v33-stable')", status: "direct" },
            { from: "OWASP CRS XSS", to: "evaluatePreconfiguredExpr('xss-v33-stable')", status: "direct" },
            { from: "OWASP CRS RFI/LFI", to: "evaluatePreconfiguredExpr('rfi/lfi-v33-stable')", status: "direct" },
            { from: "Microsoft_BotManagerRuleSet", to: "Adaptive Protection + reCAPTCHA", status: "partial" },
            { from: "Custom RateLimitRule", to: "throttle action + rate_limit_options", status: "direct" },
            { from: "Custom MatchRule (IP)", to: "SRC_IPS_V1 deny rule", status: "direct" },
            { from: "Custom MatchRule (Geo)", to: "origin.region_code expression", status: "direct" },
            { from: "OWASP CRS exclusions", to: "preconfiguredExprOverrides sensitivity level", status: "manual" },
        ]
    },

    // ── 5. GCP → AWS ────────────────────────────────────────────
    "gcp-to-aws": {
        label: "GCP Cloud Armor → AWS WAFv2",
        from: "GCP", to: "AWS",
        fromColor: "#4285F4", toColor: "#FF9900",
        phases: [
            {
                id: 1, name: "Discovery & Audit", duration: "Week 1–2", icon: "🔍",
                tasks: [
                    { id: "ga1", text: "Export all Cloud Armor security policies", cmd: `gcloud compute security-policies list --format=json > policies.json\ngcloud compute security-policies describe prod-waf-policy --format=json > policy-detail.json` },
                    { id: "ga2", text: "Export all backend service WAF associations", cmd: `gcloud compute backend-services list --format=json\ngcloud compute backend-services describe prod-backend \\\n  --global --format=json | jq .securityPolicy` },
                    { id: "ga3", text: "Export 30-day Cloud Armor logs from Cloud Logging", cmd: `gcloud logging read \\\n  'resource.type="http_load_balancer" AND jsonPayload.enforcedSecurityPolicy.outcome="DENY"' \\\n  --freshness=30d --format=json > waf-logs.json` },
                    { id: "ga4", text: "Analyze top blocked rules and attack types", cmd: `gcloud logging read 'resource.type="http_load_balancer"' \\\n  --format='value(jsonPayload.enforcedSecurityPolicy.name)' \\\n  | sort | uniq -c | sort -rn | head -20` },
                    { id: "ga5", text: "Confirm AWS account, VPC, and ALB are ready", cmd: `aws ec2 describe-vpcs --filters "Name=tag:Env,Values=prod"\naws elbv2 describe-load-balancers` },
                ]
            },
            {
                id: 2, name: "Rule Mapping", duration: "Week 2–3", icon: "🗺️",
                tasks: [
                    { id: "ga6", text: "Map GCP preconfigured expressions → AWS Managed Rule Groups", cmd: `# sqli-v33-stable  → AWSManagedRulesSQLiRuleSet\n# xss-v33-stable   → AWSManagedRulesCommonRuleSet\n# rce-v33-stable   → AWSManagedRulesCommonRuleSet\n# lfi-v33-stable   → AWSManagedRulesCommonRuleSet` },
                    { id: "ga7", text: "Convert GCP throttle rules → AWS rate-based rules", cmd: `# GCP: count=2000, interval_sec=300\nrate_based_statement {\n  limit=2000  # per 5 min\n  aggregate_key_type="IP"\n}` },
                    { id: "ga8", text: "Convert GCP SRC_IPS_V1 deny rules → AWS IP sets", cmd: `jq '.rules[] | select(.match.config.srcIpRanges) | .match.config.srcIpRanges' policy-detail.json\n\naws wafv2 create-ip-set \\\n  --name blocked-ips --scope REGIONAL \\\n  --ip-address-version IPV4 --addresses "1.2.3.4/32"` },
                    { id: "ga9", text: "Convert GCP geo expression → AWS Geo match statement", cmd: `statement {\n  geo_match_statement { country_codes=["CN","RU"] }\n}` },
                    { id: "ga10", text: "Map GCP Adaptive Protection → AWS Shield Advanced + Bot Control", cmd: `# GCP Adaptive Protection (ML DDoS)\n# → AWS Shield Advanced + AWSManagedRulesBotControlRuleSet` },
                ]
            },
            {
                id: 3, name: "AWS WAF Setup", duration: "Week 3–4", icon: "⚙️",
                tasks: [
                    { id: "ga11", text: "Create AWS Web ACL with all managed and custom rules", cmd: `resource "aws_wafv2_web_acl" "main" {\n  name="prod-web-acl" scope="REGIONAL"\n  default_action { allow {} }\n  rule {\n    name="SQLi" priority=1\n    override_action { none {} }\n    statement {\n      managed_rule_group_statement {\n        name="AWSManagedRulesSQLiRuleSet" vendor_name="AWS"\n      }\n    }\n  }\n}` },
                    { id: "ga12", text: "Create IP sets from GCP blocked IP lists and reference in rules", cmd: `resource "aws_wafv2_ip_set" "blocked" {\n  name="blocked-ips" scope="REGIONAL"\n  ip_address_version="IPV4"\n  addresses=["1.2.3.4/32","5.6.7.8/32"]\n}` },
                    { id: "ga13", text: "Associate Web ACL with ALB", cmd: `resource "aws_wafv2_web_acl_association" "alb" {\n  resource_arn=aws_lb.main.arn\n  web_acl_arn=aws_wafv2_web_acl.main.arn\n}` },
                    { id: "ga14", text: "Set up WAF logging to Kinesis Firehose and S3", cmd: `resource "aws_wafv2_web_acl_logging_configuration" "main" {\n  log_destination_configs=[aws_kinesis_firehose_delivery_stream.waf.arn]\n  resource_arn=aws_wafv2_web_acl.main.arn\n}` },
                    { id: "ga15", text: "Create CloudWatch dashboards and block-rate alarms", cmd: `aws cloudwatch put-dashboard --dashboard-name WAF-Prod \\\n  --dashboard-body file://waf-dashboard.json` },
                ]
            },
            {
                id: 4, name: "Parallel Run & Testing", duration: "Week 4–5", icon: "🧪",
                tasks: [
                    { id: "ga16", text: "Split traffic 10% to AWS ALB using Cloud DNS weighted routing", cmd: `gcloud dns record-sets update prod.example.com \\\n  --zone=prod-zone --type=A \\\n  --routing-policy-data="10=aws-alb-ip;90=gcp-lb-ip"` },
                    { id: "ga17", text: "Run OWASP ZAP automated scan against AWS WAF endpoint", cmd: `zap-cli quick-scan --self-contained https://prod-aws.example.com` },
                    { id: "ga18", text: "Test SQLi / XSS / RCE payloads against AWS WAF", cmd: `curl "https://prod-aws.example.com/?id=1' OR '1'='1"  # Expect 403\ncurl "https://prod-aws.example.com/?q=<script>alert(1)</script>"  # Expect 403` },
                    { id: "ga19", text: "Compare AWS vs GCP WAF block decisions side by side", cmd: `aws cloudwatch get-metric-statistics \\\n  --namespace AWS/WAFV2 --metric-name BlockedRequests \\\n  --period 3600 --statistics Sum \\\n  --start-time 2024-01-01T00:00:00Z --end-time 2024-01-02T00:00:00Z` },
                    { id: "ga20", text: "Tune false positives and retest with real app traffic", cmd: "" },
                ]
            },
            {
                id: 5, name: "Cutover & Decommission", duration: "Week 5–6", icon: "🚀",
                tasks: [
                    { id: "ga21", text: "Shift 100% Cloud DNS traffic to AWS ALB", cmd: `gcloud dns record-sets update prod.example.com \\\n  --routing-policy-data="100=aws-alb-ip;0=gcp-lb-ip"` },
                    { id: "ga22", text: "Monitor AWS CloudWatch WAF metrics 48 hours post-cutover", cmd: `aws cloudwatch get-metric-statistics \\\n  --namespace AWS/WAFV2 --metric-name BlockedRequests \\\n  --period 300 --statistics Sum \\\n  --start-time $(date -u -d '5 min ago' +%FT%TZ) \\\n  --end-time $(date -u +%FT%TZ)` },
                    { id: "ga23", text: "Delete GCP Cloud Armor security policy", cmd: `gcloud compute security-policies delete prod-waf-policy --quiet` },
                    { id: "ga24", text: "Archive GCP WAF config to S3", cmd: `aws s3 cp policy-detail.json s3://prod-archive/waf/gcp-old-config/` },
                    { id: "ga25", text: "Update CMDB, Confluence runbooks, and on-call docs", cmd: "" },
                ]
            }
        ],
        ruleMapping: [
            { from: "evaluatePreconfiguredExpr('sqli-v33-stable')", to: "AWSManagedRulesSQLiRuleSet", status: "direct" },
            { from: "evaluatePreconfiguredExpr('xss-v33-stable')", to: "AWSManagedRulesCommonRuleSet", status: "direct" },
            { from: "evaluatePreconfiguredExpr('rce/lfi/rfi')", to: "AWSManagedRulesCommonRuleSet", status: "partial" },
            { from: "SRC_IPS_V1 deny rule", to: "IP Set reference statement", status: "direct" },
            { from: "throttle action (rate limit)", to: "Rate-based rule statement", status: "direct" },
            { from: "origin.region_code expression", to: "Geo match statement", status: "direct" },
            { from: "Adaptive Protection (ML DDoS)", to: "AWS Shield Advanced + Bot Control", status: "partial" },
            { from: "Custom CEL expression", to: "Regex pattern set / byte match", status: "manual" },
        ]
    },

    // ── 6. On-Prem → AWS ────────────────────────────────────────
    "onprem-to-aws": {
        label: "On-Prem (F5/NGINX) → AWS WAFv2",
        from: "On-Prem", to: "AWS",
        fromColor: "#e11d48", toColor: "#FF9900",
        phases: [
            {
                id: 1, name: "Discovery & Audit", duration: "Week 1–2", icon: "🔍",
                tasks: [
                    { id: "oa1", text: "Export F5 ASM or NGINX App Protect WAF policy (XML/JSON)", cmd: `# F5 ASM\ntmsh save asm policy /Common/prod-waf-policy xml-file /var/tmp/prod-policy.xml\n\n# NGINX App Protect\ncat /etc/app_protect/policy.json` },
                    { id: "oa2", text: "Export F5 iRules and data groups used for WAF logic", cmd: `tmsh list ltm rule > irules.txt\ntmsh list ltm data-group > datagroups.txt` },
                    { id: "oa3", text: "Collect WAF logs from syslog / Splunk (30 days)", cmd: `index=waf_logs sourcetype=f5:bigip:asm earliest=-30d\n| table _time, attack_type, request_uri, src_ip, action\n| outputcsv waf-logs.csv` },
                    { id: "oa4", text: "Document all virtual servers, pools, and SSL termination", cmd: `tmsh list ltm virtual > virtuals.txt\ntmsh list ltm pool > pools.txt\ntmsh list ltm profile client-ssl > ssl-profiles.txt` },
                    { id: "oa5", text: "Assess network path — confirm AWS VPC, ALB, and connectivity", cmd: `aws ec2 describe-vpcs\naws elbv2 describe-load-balancers\n# Plan Direct Connect or VPN if hybrid needed` },
                ]
            },
            {
                id: 2, name: "Rule Mapping", duration: "Week 2–3", icon: "🗺️",
                tasks: [
                    { id: "oa6", text: "Map F5 ASM violation types → AWS Managed Rule groups", cmd: `# F5 VIOL_SQL_INJECTION      → AWSManagedRulesSQLiRuleSet\n# F5 VIOL_XSS                → AWSManagedRulesCommonRuleSet\n# F5 VIOL_COMMAND_EXECUTION  → AWSManagedRulesCommonRuleSet\n# F5 VIOL_FILE_UPLOAD        → Custom byte-match rule\n# F5 VIOL_HTTP_PROTOCOL      → AWSManagedRulesCommonRuleSet` },
                    { id: "oa7", text: "Convert F5 data groups (IP blacklists) → AWS IP sets", cmd: `tmsh list ltm data-group /Common/blocked-ips\n\naws wafv2 create-ip-set \\\n  --name blocked-ips --scope REGIONAL \\\n  --ip-address-version IPV4 --addresses "1.2.3.4/32"` },
                    { id: "oa8", text: "Convert F5 iRule rate-limiting logic → AWS rate-based rules", cmd: `# F5: if { [table lookup -subtable ratelimit [IP::client_addr]] > 100 }\nrate_based_statement {\n  limit=2000; aggregate_key_type="IP"\n}` },
                    { id: "oa9", text: "Convert F5 iRule URI/header checks → AWS byte match rules", cmd: `# F5: if { [HTTP::uri] starts_with "/admin" }\nbyte_match_statement {\n  search_string="/admin"\n  field_to_match { uri_path {} }\n  positional_constraint="STARTS_WITH"\n}` },
                    { id: "oa10", text: "Identify any F5 bot signatures → map to AWS Bot Control", cmd: `# F5 Bot Defense signatures\n# → AWS AWSManagedRulesBotControlRuleSet\n# or custom User-Agent byte match rules` },
                ]
            },
            {
                id: 3, name: "AWS WAF Setup", duration: "Week 3–4", icon: "⚙️",
                tasks: [
                    { id: "oa11", text: "Create AWS Web ACL with managed rules (start in COUNT mode)", cmd: `resource "aws_wafv2_web_acl" "main" {\n  name="prod-web-acl" scope="REGIONAL"\n  default_action { allow {} }\n  rule {\n    name="SQLi" priority=1\n    override_action { count {} }  # COUNT mode first\n    statement {\n      managed_rule_group_statement {\n        name="AWSManagedRulesSQLiRuleSet" vendor_name="AWS"\n      }\n    }\n  }\n}` },
                    { id: "oa12", text: "Recreate F5 iRule logic as AWS custom rules / Lambda@Edge", cmd: `# For complex iRule logic not expressible in AWS WAF:\nresource "aws_lambda_function" "waf_logic" {\n  function_name="custom-waf-logic"\n  runtime="python3.11"\n  handler="main.handler"\n}` },
                    { id: "oa13", text: "Upload IP blocklists as AWS IP sets and reference in rules", cmd: `resource "aws_wafv2_ip_set" "blocked" {\n  name="f5-migrated-blocked-ips" scope="REGIONAL"\n  ip_address_version="IPV4"\n  addresses=var.blocked_ips\n}` },
                    { id: "oa14", text: "Configure WAF logging to Kinesis Firehose → S3", cmd: `resource "aws_wafv2_web_acl_logging_configuration" "main" {\n  log_destination_configs=[aws_kinesis_firehose_delivery_stream.waf.arn]\n  resource_arn=aws_wafv2_web_acl.main.arn\n}` },
                    { id: "oa15", text: "Set up CloudWatch alarms for block spikes and latency", cmd: `aws cloudwatch put-metric-alarm \\\n  --alarm-name WAF-BlockSpike --namespace AWS/WAFV2 \\\n  --metric-name BlockedRequests \\\n  --threshold 500 --period 60 --alarm-actions <sns-arn>` },
                ]
            },
            {
                id: 4, name: "Parallel Run & Testing", duration: "Week 4–6", icon: "🧪",
                tasks: [
                    { id: "oa16", text: "Route 5% traffic to AWS ALB — keep F5 as primary", cmd: `# Route53 weighted routing\n# weighted-routing.json: 95% → F5, 5% → AWS ALB\naws route53 change-resource-record-sets \\\n  --hosted-zone-id <zone-id> \\\n  --change-batch file://weighted-routing.json` },
                    { id: "oa17", text: "Run Burp Suite / ZAP scans against AWS WAF", cmd: `zap-cli quick-scan --self-contained https://prod-aws.example.com\n\nsqlmap -u "https://prod-aws.example.com/api?id=1" \\\n  --level=3 --risk=2 --batch` },
                    { id: "oa18", text: "Compare F5 vs AWS WAF block decisions side by side", cmd: `aws wafv2 get-sampled-requests \\\n  --web-acl-arn <arn> --rule-metric-name SQLi \\\n  --scope REGIONAL \\\n  --time-window StartTime=<epoch>,EndTime=<epoch> \\\n  --max-items 100` },
                    { id: "oa19", text: "Switch AWS WAF rules from COUNT → BLOCK after tuning", cmd: `# Change override_action from count{} to none{}\nterraform apply -target=aws_wafv2_web_acl.main` },
                    { id: "oa20", text: "Conduct full regression test of application with AWS WAF active", cmd: "" },
                ]
            },
            {
                id: 5, name: "Cutover & Decommission", duration: "Week 6–7", icon: "🚀",
                tasks: [
                    { id: "oa21", text: "Shift 100% traffic to AWS ALB — retire F5 virtual server", cmd: `aws route53 change-resource-record-sets \\\n  --hosted-zone-id <zone-id> \\\n  --change-batch '{"Changes":[{"Action":"UPSERT","ResourceRecordSet":{"Name":"prod.example.com","Type":"A","AliasTarget":{"DNSName":"<alb-dns>","EvaluateTargetHealth":true}}}]}'` },
                    { id: "oa22", text: "Monitor AWS WAF CloudWatch for 72 hours (extra buffer)", cmd: `aws cloudwatch get-metric-statistics \\\n  --namespace AWS/WAFV2 --metric-name BlockedRequests \\\n  --period 300 --statistics Sum \\\n  --start-time $(date -u -d '1 hour ago' +%FT%TZ) \\\n  --end-time $(date -u +%FT%TZ)` },
                    { id: "oa23", text: "Disable F5 ASM policy on virtual server (do not delete yet)", cmd: `tmsh modify ltm virtual prod-vs \\\n  profiles delete { prod-waf-policy }` },
                    { id: "oa24", text: "Archive F5 config, iRules, ASM policy XML to S3", cmd: `aws s3 cp prod-policy.xml s3://prod-archive/waf/f5-legacy/\naws s3 cp irules.txt s3://prod-archive/waf/f5-legacy/` },
                    { id: "oa25", text: "Decommission F5 hardware / VM after 30-day hold period", cmd: `# After 30 days:\ntmsh delete ltm virtual prod-vs\ntmsh delete asm policy /Common/prod-waf-policy` },
                ]
            }
        ],
        ruleMapping: [
            { from: "F5 VIOL_SQL_INJECTION", to: "AWSManagedRulesSQLiRuleSet", status: "direct" },
            { from: "F5 VIOL_XSS", to: "AWSManagedRulesCommonRuleSet", status: "direct" },
            { from: "F5 VIOL_COMMAND_EXECUTION", to: "AWSManagedRulesCommonRuleSet", status: "partial" },
            { from: "F5 VIOL_HTTP_PROTOCOL", to: "AWSManagedRulesCommonRuleSet", status: "direct" },
            { from: "F5 iRule IP blacklist", to: "IP Set reference statement", status: "manual" },
            { from: "F5 iRule rate limiting", to: "Rate-based rule statement", status: "manual" },
            { from: "F5 iRule URI/header match", to: "Byte match statement", status: "manual" },
            { from: "F5 Bot Defense signatures", to: "AWSManagedRulesBotControlRuleSet", status: "partial" },
        ]
    },

    // ── 7. On-Prem → Azure ──────────────────────────────────────
    "onprem-to-azure": {
        label: "On-Prem (F5/NGINX) → Azure WAF v2",
        from: "On-Prem", to: "Azure",
        fromColor: "#e11d48", toColor: "#0078D4",
        phases: [
            {
                id: 1, name: "Discovery & Audit", duration: "Week 1–2", icon: "🔍",
                tasks: [
                    { id: "oz1", text: "Export F5 ASM policy XML and all iRules", cmd: `tmsh save asm policy /Common/prod-waf-policy xml-file /var/tmp/policy.xml\ntmsh list ltm rule > irules.txt\ntmsh list ltm data-group > datagroups.txt` },
                    { id: "oz2", text: "Collect WAF violation logs from Splunk / syslog (30 days)", cmd: `index=f5_asm earliest=-30d\n| table _time, attack_type, uri, src_ip, action\n| outputcsv f5-waf-logs.csv` },
                    { id: "oz3", text: "Document F5 virtual servers, pools, SSL profiles", cmd: `tmsh list ltm virtual\ntmsh list ltm pool\ntmsh list ltm profile client-ssl` },
                    { id: "oz4", text: "Provision Azure subscription, resource group, and App Gateway", cmd: `az group create --name prod-waf-rg --location eastus\naz network application-gateway create \\\n  --name prod-app-gw --resource-group prod-waf-rg \\\n  --sku WAF_v2 --capacity 2` },
                    { id: "oz5", text: "Plan hybrid connectivity (ExpressRoute or VPN Gateway)", cmd: `az network vnet-gateway create \\\n  --name prod-vpn-gw --resource-group prod-rg \\\n  --vnet prod-vnet --gateway-type Vpn --sku VpnGw1` },
                ]
            },
            {
                id: 2, name: "Rule Mapping", duration: "Week 2–3", icon: "🗺️",
                tasks: [
                    { id: "oz6", text: "Map F5 ASM violation types → Azure OWASP CRS rules", cmd: `# F5 VIOL_SQL_INJECTION     → Azure OWASP CRS SQLi rules\n# F5 VIOL_XSS               → Azure OWASP CRS XSS rules\n# F5 VIOL_COMMAND_EXECUTION → Azure OWASP CRS RCE rules\n# F5 VIOL_HTTP_PROTOCOL     → Azure OWASP CRS Protocol rules` },
                    { id: "oz7", text: "Convert F5 data group IP lists → Azure custom MatchRule (IP)", cmd: `custom_rules {\n  name="BlockBadIPs" priority=1 rule_type="MatchRule" action="Block"\n  match_conditions {\n    match_variables { variable_name="RemoteAddr" }\n    operator="IPMatch" match_values=["1.2.3.4","5.6.7.8"]\n  }\n}` },
                    { id: "oz8", text: "Convert F5 iRule rate limiting → Azure RateLimitRule", cmd: `custom_rules {\n  name="RateLimit" priority=2 rule_type="RateLimitRule" action="Block"\n  rate_limit_duration="FiveMins" rate_limit_threshold=2000\n  match_conditions {\n    match_variables { variable_name="RemoteAddr" }\n    operator="IPMatch" negation_condition=true\n    match_values=["10.0.0.0/8"]\n  }\n}` },
                    { id: "oz9", text: "Map F5 iRule URI checks → Azure custom byte match rules", cmd: `match_conditions {\n  match_variables { variable_name="RequestUri" }\n  operator="Contains" match_values=["/admin","/internal"]\n}` },
                    { id: "oz10", text: "Document F5 Bot Defense → Azure Bot Manager RuleSet mapping", cmd: `managed_rule_set {\n  type="Microsoft_BotManagerRuleSet" version="1.0"\n}` },
                ]
            },
            {
                id: 3, name: "Azure WAF Setup", duration: "Week 3–4", icon: "⚙️",
                tasks: [
                    { id: "oz11", text: "Create Azure WAF policy with OWASP 3.2 in Detection mode", cmd: `resource "azurerm_web_application_firewall_policy" "main" {\n  name="prod-waf-policy"\n  managed_rules {\n    managed_rule_set { type="OWASP" version="3.2" }\n    managed_rule_set { type="Microsoft_BotManagerRuleSet" version="1.0" }\n  }\n  policy_settings { mode="Detection" }\n}` },
                    { id: "oz12", text: "Recreate F5 iRule logic as Azure custom WAF rules", cmd: `# Complex iRule logic → Azure custom rules\n# or Azure API Management policies for API-level logic` },
                    { id: "oz13", text: "Associate WAF policy with App Gateway", cmd: `resource "azurerm_application_gateway" "main" {\n  sku { name="WAF_v2" tier="WAF_v2" capacity=2 }\n  firewall_policy_id=azurerm_web_application_firewall_policy.main.id\n}` },
                    { id: "oz14", text: "Configure Log Analytics for WAF firewall and access logs", cmd: `az monitor diagnostic-settings create \\\n  --name waf-diag --resource <app-gw-id> \\\n  --workspace <log-analytics-id> \\\n  --logs '[{"category":"ApplicationGatewayFirewallLog","enabled":true}]'` },
                    { id: "oz15", text: "Set up Azure Monitor alert for block rate anomalies", cmd: `az monitor metrics alert create \\\n  --name WAFBlockAlert --resource <app-gw-id> \\\n  --metric BlockedRequests --condition "total > 1000" \\\n  --window-size 5m --action <action-group-id>` },
                ]
            },
            {
                id: 4, name: "Parallel Run & Testing", duration: "Week 4–6", icon: "🧪",
                tasks: [
                    { id: "oz16", text: "Route 5% traffic to Azure App Gateway — F5 remains primary", cmd: `az network traffic-manager endpoint create \\\n  --name azure-ep --profile-name prod-tm \\\n  --type azureEndpoints --weight 5 \\\n  --target-resource-id <app-gw-public-ip-id>` },
                    { id: "oz17", text: "Run OWASP ZAP / Burp Suite against Azure WAF in Detection mode", cmd: `zap-cli quick-scan --self-contained https://prod-azure.example.com` },
                    { id: "oz18", text: "Analyze Azure WAF Detection logs — tune exclusions", cmd: `az monitor log-analytics query --workspace <id> \\\n  --analytics-query "AzureDiagnostics | where OperationName=='ApplicationGatewayFirewall' | where action_s=='Detected' | summarize count() by ruleId_s"` },
                    { id: "oz19", text: "Switch Azure WAF from Detection → Prevention mode", cmd: `az network application-gateway waf-policy policy-setting update \\\n  --policy-name prod-waf-policy \\\n  --resource-group prod-waf-rg --mode Prevention` },
                    { id: "oz20", text: "Validate app functionality with WAF in Prevention mode", cmd: "" },
                ]
            },
            {
                id: 5, name: "Cutover & Decommission", duration: "Week 6–7", icon: "🚀",
                tasks: [
                    { id: "oz21", text: "Shift 100% traffic to Azure App Gateway", cmd: `az network traffic-manager endpoint update --name azure-ep --weight 100\naz network traffic-manager endpoint update --name f5-ep --weight 0` },
                    { id: "oz22", text: "Monitor Azure WAF for 72 hours post-cutover", cmd: `az monitor log-analytics query --workspace <id> \\\n  --analytics-query "AzureDiagnostics | where TimeGenerated > ago(1h) | summarize count() by action_s"` },
                    { id: "oz23", text: "Disable F5 ASM policy — do not delete for 30 days", cmd: `tmsh modify ltm virtual prod-vs profiles delete { prod-waf-policy }` },
                    { id: "oz24", text: "Archive F5 configs, iRules, ASM policy to Azure Blob Storage", cmd: `az storage blob upload-batch \\\n  --account-name prodarchive \\\n  --destination waf-archive \\\n  --source /var/tmp/f5-backup/` },
                    { id: "oz25", text: "Decommission F5 after 30-day hold and update asset register", cmd: "" },
                ]
            }
        ],
        ruleMapping: [
            { from: "F5 VIOL_SQL_INJECTION", to: "OWASP CRS 3.2 SQLi Rules", status: "direct" },
            { from: "F5 VIOL_XSS", to: "OWASP CRS 3.2 XSS Rules", status: "direct" },
            { from: "F5 VIOL_COMMAND_EXECUTION", to: "OWASP CRS 3.2 RCE Rules", status: "partial" },
            { from: "F5 VIOL_HTTP_PROTOCOL", to: "OWASP CRS Protocol Enforcement", status: "direct" },
            { from: "F5 iRule IP blacklist", to: "Custom MatchRule (IPMatch)", status: "manual" },
            { from: "F5 iRule rate limiting", to: "Custom RateLimitRule", status: "manual" },
            { from: "F5 iRule URI match", to: "Custom MatchRule (RequestUri)", status: "manual" },
            { from: "F5 Bot Defense", to: "Microsoft_BotManagerRuleSet 1.0", status: "partial" },
        ]
    },

    // ── 8. On-Prem → GCP ────────────────────────────────────────
    "onprem-to-gcp": {
        label: "On-Prem (F5/NGINX) → GCP Cloud Armor",
        from: "On-Prem", to: "GCP",
        fromColor: "#e11d48", toColor: "#4285F4",
        phases: [
            {
                id: 1, name: "Discovery & Audit", duration: "Week 1–2", icon: "🔍",
                tasks: [
                    { id: "og1", text: "Export F5 ASM policy and NGINX App Protect policy", cmd: `# F5 ASM\ntmsh save asm policy /Common/prod-waf-policy xml-file /var/tmp/policy.xml\n\n# NGINX App Protect\ncat /etc/app_protect/policy.json > nginx-policy-backup.json` },
                    { id: "og2", text: "Export F5 iRules, data groups, and SSL profiles", cmd: `tmsh list ltm rule > irules.txt\ntmsh list ltm data-group > datagroups.txt\ntmsh list ltm profile client-ssl > ssl.txt` },
                    { id: "og3", text: "Collect WAF logs from syslog / Splunk (30 days)", cmd: `index=f5_asm earliest=-30d\n| table _time, attack_type, uri, src_ip, action\n| outputcsv f5-logs.csv` },
                    { id: "og4", text: "Enable GCP APIs and create GCP project structure", cmd: `gcloud services enable compute.googleapis.com\ngcloud services enable logging.googleapis.com\ngcloud services enable networksecurity.googleapis.com` },
                    { id: "og5", text: "Plan GCP network topology (VPC, subnets, LB, Cloud NAT)", cmd: `# On-prem → Cloud Interconnect/VPN → GCP VPC\n# GCP HTTPS LB → Cloud Armor → GKE/GCE backend` },
                ]
            },
            {
                id: 2, name: "Rule Mapping", duration: "Week 2–3", icon: "🗺️",
                tasks: [
                    { id: "og6", text: "Map F5 ASM violations → GCP Cloud Armor preconfigured rules", cmd: `# F5 VIOL_SQL_INJECTION     → evaluatePreconfiguredExpr('sqli-v33-stable')\n# F5 VIOL_XSS               → evaluatePreconfiguredExpr('xss-v33-stable')\n# F5 VIOL_COMMAND_EXECUTION → evaluatePreconfiguredExpr('rce-v33-stable')\n# F5 VIOL_FILE_UPLOAD       → Custom CEL expression` },
                    { id: "og7", text: "Convert F5 data group IPs → GCP SRC_IPS_V1 deny rules", cmd: `rule {\n  action="deny(403)" priority=100\n  match {\n    versioned_expr="SRC_IPS_V1"\n    config { src_ip_ranges=["1.2.3.4/32","5.6.7.8/32"] }\n  }\n}` },
                    { id: "og8", text: "Convert F5 iRule rate limiting → GCP throttle action", cmd: `rule {\n  action="throttle" priority=200\n  rate_limit_options {\n    conform_action="allow" exceed_action="deny(429)"\n    enforce_on_key="IP"\n    rate_limit_threshold { count=2000; interval_sec=300 }\n  }\n}` },
                    { id: "og9", text: "Convert F5 geo-IP blocking → GCP origin.region_code expression", cmd: `expression = "origin.region_code == 'CN' || origin.region_code == 'KP'"` },
                    { id: "og10", text: "Map complex F5 iRule logic → GCP custom CEL expressions", cmd: `# GCP CEL can match:\n# request.path, request.headers, request.method\n# Example URI block:\nexpression = "request.path.matches('/admin/.*') && !inIpRange(origin.ip, '10.0.0.0/8')"` },
                ]
            },
            {
                id: 3, name: "GCP Cloud Armor Setup", duration: "Week 3–4", icon: "⚙️",
                tasks: [
                    { id: "og11", text: "Create Cloud Armor security policy with all OWASP rules", cmd: `resource "google_compute_security_policy" "waf" {\n  name="prod-waf-policy"\n  rule { action="deny(403)" priority=1000\n    match { expr { expression="evaluatePreconfiguredExpr('sqli-v33-stable')" } } }\n  rule { action="deny(403)" priority=1001\n    match { expr { expression="evaluatePreconfiguredExpr('xss-v33-stable')" } } }\n  rule { action="deny(403)" priority=1002\n    match { expr { expression="evaluatePreconfiguredExpr('rce-v33-stable')" } } }\n  rule { action="deny(403)" priority=1003\n    match { expr { expression="evaluatePreconfiguredExpr('lfi-v33-stable')" } } }\n}` },
                    { id: "og12", text: "Enable Adaptive Protection (ML-based DDoS)", cmd: `adaptive_protection_config {\n  layer_7_ddos_defense_config { enable=true; rule_visibility="STANDARD" }\n}` },
                    { id: "og13", text: "Attach Cloud Armor policy to HTTPS Load Balancer backend", cmd: `resource "google_compute_backend_service" "web" {\n  security_policy=google_compute_security_policy.waf.id\n}` },
                    { id: "og14", text: "Enable full WAF logging to Cloud Logging", cmd: `log_config { enable=true; metadata="INCLUDE_ALL_HEADERS" }` },
                    { id: "og15", text: "Configure Cloud Monitoring alerts for anomalous block rates", cmd: `gcloud alpha monitoring policies create --policy-from-file=alert.json` },
                ]
            },
            {
                id: 4, name: "Parallel Run & Testing", duration: "Week 4–6", icon: "🧪",
                tasks: [
                    { id: "og16", text: "Route 5% traffic to GCP LB via F5 GTM or DNS", cmd: `# Cloud DNS weighted routing:\ngcloud dns record-sets update prod.example.com \\\n  --routing-policy-data="5=gcp-lb-ip;95=f5-vip"` },
                    { id: "og17", text: "Run OWASP ZAP scan against GCP Cloud Armor", cmd: `zap-cli quick-scan --self-contained https://prod-gcp.example.com` },
                    { id: "og18", text: "Test known attack payloads — validate Cloud Armor blocks", cmd: `curl "https://prod-gcp.example.com/?id=1 OR 1=1"  # Expect 403\ncurl "https://prod-gcp.example.com/?q=<script>"  # Expect 403\ncurl "https://prod-gcp.example.com/?cmd=cat /etc/passwd"  # Expect 403` },
                    { id: "og19", text: "Compare F5 vs Cloud Armor block logs — tune false positives", cmd: `gcloud logging read \\\n  'jsonPayload.enforcedSecurityPolicy.outcome="DENY"' \\\n  --limit=500 --format=json` },
                    { id: "og20", text: "Load test GCP endpoint — validate latency parity with F5", cmd: `k6 run --vus 1000 --duration 120s loadtest.js` },
                ]
            },
            {
                id: 5, name: "Cutover & Decommission", duration: "Week 6–7", icon: "🚀",
                tasks: [
                    { id: "og21", text: "Shift 100% traffic to GCP HTTPS Load Balancer", cmd: `gcloud dns record-sets update prod.example.com \\\n  --routing-policy-data="100=gcp-lb-ip;0=f5-vip"` },
                    { id: "og22", text: "Monitor GCP Cloud Armor and Logging for 72 hours", cmd: `gcloud logging read 'resource.type="http_load_balancer"' \\\n  --freshness=1h --format=json | jq 'length'` },
                    { id: "og23", text: "Disable F5 ASM policy on virtual server (hold 30 days)", cmd: `tmsh modify ltm virtual prod-vs profiles delete { prod-waf-policy }` },
                    { id: "og24", text: "Archive F5 configs, iRules, ASM policy to GCS", cmd: `gsutil cp /var/tmp/policy.xml gs://prod-archive/waf/f5-legacy/\ngsutil cp irules.txt gs://prod-archive/waf/f5-legacy/` },
                    { id: "og25", text: "Decommission F5 after 30-day hold and update documentation", cmd: "" },
                ]
            }
        ],
        ruleMapping: [
            { from: "F5 VIOL_SQL_INJECTION", to: "evaluatePreconfiguredExpr('sqli-v33-stable')", status: "direct" },
            { from: "F5 VIOL_XSS", to: "evaluatePreconfiguredExpr('xss-v33-stable')", status: "direct" },
            { from: "F5 VIOL_COMMAND_EXECUTION", to: "evaluatePreconfiguredExpr('rce-v33-stable')", status: "partial" },
            { from: "F5 VIOL_HTTP_PROTOCOL", to: "Custom CEL expression (request.method)", status: "manual" },
            { from: "F5 iRule IP blacklist", to: "SRC_IPS_V1 deny rule", status: "manual" },
            { from: "F5 iRule rate limiting", to: "throttle action + rate_limit_options", status: "manual" },
            { from: "F5 iRule URI match", to: "Custom CEL (request.path.matches)", status: "manual" },
            { from: "F5 Bot Defense", to: "Adaptive Protection + reCAPTCHA", status: "partial" },
        ]
    }
};

// ─────────────────────────────────────────────────────────────
// COMPONENT
// ─────────────────────────────────────────────────────────────
const allMigrations = [
    { key: "aws-to-azure", label: "AWS → Azure", from: "AWS", to: "Azure" },
    { key: "aws-to-gcp", label: "AWS → GCP", from: "AWS", to: "GCP" },
    { key: "azure-to-aws", label: "Azure → AWS", from: "Azure", to: "AWS" },
    { key: "azure-to-gcp", label: "Azure → GCP", from: "Azure", to: "GCP" },
    { key: "gcp-to-aws", label: "GCP → AWS", from: "GCP", to: "AWS" },
    { key: "onprem-to-aws", label: "On-Prem → AWS", from: "On-Prem", to: "AWS" },
    { key: "onprem-to-azure", label: "On-Prem → Azure", from: "On-Prem", to: "Azure" },
    { key: "onprem-to-gcp", label: "On-Prem → GCP", from: "On-Prem", to: "GCP" },
];

export default function WAFMigration() {
    const [selectedMigration, setSelectedMigration] = useState("aws-to-azure");
    const [activePhase, setActivePhase] = useState(1);
    const [completedTasks, setCompletedTasks] = useState({});
    const [expandedTask, setExpandedTask] = useState(null);
    const [activeTab, setActiveTab] = useState("checklist");

    const migration = migrations[selectedMigration];
    const toggleTask = (id) => setCompletedTasks(prev => ({ ...prev, [id]: !prev[id] }));
    const getPhaseProgress = (phase) => {
        const done = phase.tasks.filter(t => completedTasks[t.id]).length;
        return Math.round((done / phase.tasks.length) * 100);
    };
    const totalTasks = migration.phases.flatMap(p => p.tasks).length;
    const totalDone = migration.phases.flatMap(p => p.tasks).filter(t => completedTasks[t.id]).length;
    const overallProgress = Math.round((totalDone / totalTasks) * 100);

    return (
        <div style={{ minHeight: "100vh", background: "#0a0e1a", fontFamily: "'JetBrains Mono','Fira Code',monospace", color: "#e2e8f0" }}>
            <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;600;700&family=Syne:wght@700;800&display=swap');
        ::-webkit-scrollbar{width:4px}::-webkit-scrollbar-track{background:#0a0e1a}::-webkit-scrollbar-thumb{background:#334155;border-radius:2px}
        .task-row:hover{background:rgba(99,102,241,0.08)!important}
        .phase-btn:hover{border-color:#6366f1!important}
        .mgr-btn:hover{background:rgba(99,102,241,0.15)!important}
        .cmd-block{background:#0d1117;border:1px solid #1e293b;border-radius:6px;padding:12px;margin-top:8px;font-size:11px;color:#7ee787;white-space:pre-wrap;line-height:1.6}
        .tab-btn:hover{color:#a5b4fc!important}
        @keyframes slideIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        .slide-in{animation:slideIn 0.3s ease forwards}
      `}</style>

            {/* Header */}
            <div style={{ background: "linear-gradient(135deg,#0f172a 0%,#1e1b4b 100%)", borderBottom: "1px solid #1e293b", padding: "24px 32px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
                    <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                            <span style={{ fontSize: 22 }}>🛡️</span>
                            <span style={{ fontFamily: "Syne,sans-serif", fontSize: 22, fontWeight: 800, background: "linear-gradient(90deg,#818cf8,#38bdf8)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>WAF Migration Playbook</span>
                        </div>
                        <p style={{ color: "#64748b", fontSize: 12, margin: 0 }}>All 8 cross-cloud WAF migration paths — fully detailed</p>
                    </div>
                    <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 11, color: "#64748b", marginBottom: 4 }}>OVERALL PROGRESS</div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <div style={{ width: 120, height: 6, background: "#1e293b", borderRadius: 3, overflow: "hidden" }}>
                                <div style={{ width: `${overallProgress}%`, height: "100%", background: "linear-gradient(90deg,#6366f1,#38bdf8)", transition: "width 0.5s ease" }} />
                            </div>
                            <span style={{ fontSize: 18, fontWeight: 700, color: "#818cf8" }}>{overallProgress}%</span>
                        </div>
                        <div style={{ fontSize: 11, color: "#475569", marginTop: 2 }}>{totalDone}/{totalTasks} tasks complete</div>
                    </div>
                </div>
            </div>

            <div style={{ padding: "24px 32px", maxWidth: 1100, margin: "0 auto" }}>

                {/* Migration Selector */}
                <div style={{ marginBottom: 28 }}>
                    <div style={{ fontSize: 11, color: "#475569", marginBottom: 10, letterSpacing: "0.1em", textTransform: "uppercase" }}>Select Migration Path</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        {allMigrations.map(m => (
                            <button key={m.key} className="mgr-btn"
                                onClick={() => { setSelectedMigration(m.key); setActivePhase(1); setExpandedTask(null); setActiveTab("checklist"); }}
                                style={{ padding: "8px 16px", borderRadius: 6, border: `1px solid ${selectedMigration === m.key ? "#6366f1" : "#1e293b"}`, background: selectedMigration === m.key ? "rgba(99,102,241,0.2)" : "transparent", color: selectedMigration === m.key ? "#a5b4fc" : "#64748b", fontSize: 12, cursor: "pointer", transition: "all 0.2s", fontFamily: "inherit" }}>
                                {m.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Migration Banner */}
                <div style={{ background: "linear-gradient(135deg,rgba(99,102,241,0.1),rgba(56,189,248,0.05))", border: "1px solid #1e293b", borderRadius: 10, padding: "16px 20px", marginBottom: 24, display: "flex", alignItems: "center", gap: 16 }}>
                    <div style={{ padding: "6px 14px", borderRadius: 5, background: `rgba(0,0,0,0.3)`, border: `1px solid ${migration.fromColor}44`, color: migration.fromColor, fontSize: 13, fontWeight: 600 }}>{migration.from}</div>
                    <div style={{ flex: 1, height: 2, background: `linear-gradient(90deg, ${migration.fromColor}66, #6366f1, ${migration.toColor}66)`, position: "relative" }}>
                        <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", background: "#0a0e1a", padding: "0 8px", fontSize: 16 }}>→</div>
                    </div>
                    <div style={{ padding: "6px 14px", borderRadius: 5, background: `rgba(0,0,0,0.3)`, border: `1px solid ${migration.toColor}44`, color: migration.toColor, fontSize: 13, fontWeight: 600 }}>{migration.to}</div>
                    <div style={{ marginLeft: "auto", fontSize: 11, color: "#475569" }}>{migration.phases.length}-Phase Migration · {totalTasks} Tasks</div>
                </div>

                {/* Tabs */}
                <div style={{ display: "flex", gap: 0, marginBottom: 20, borderBottom: "1px solid #1e293b" }}>
                    {["checklist", "rulemap"].map(tab => (
                        <button key={tab} className="tab-btn"
                            onClick={() => setActiveTab(tab)}
                            style={{ padding: "10px 20px", background: "transparent", border: "none", borderBottom: `2px solid ${activeTab === tab ? "#6366f1" : "transparent"}`, color: activeTab === tab ? "#818cf8" : "#475569", fontSize: 12, cursor: "pointer", fontFamily: "inherit", letterSpacing: "0.05em", textTransform: "uppercase", transition: "all 0.2s" }}>
                            {tab === "checklist" ? "📋 Migration Checklist" : "🗺️ Rule Mapping"}
                        </button>
                    ))}
                </div>

                {/* CHECKLIST TAB */}
                {activeTab === "checklist" && (
                    <div className="slide-in" style={{ display: "grid", gridTemplateColumns: "240px 1fr", gap: 20 }}>

                        {/* Phase Sidebar */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {migration.phases.map(phase => {
                                const prog = getPhaseProgress(phase);
                                const isActive = activePhase === phase.id;
                                return (
                                    <button key={phase.id} className="phase-btn"
                                        onClick={() => { setActivePhase(phase.id); setExpandedTask(null); }}
                                        style={{ textAlign: "left", padding: "12px 14px", borderRadius: 8, border: `1px solid ${isActive ? "#6366f1" : "#1e293b"}`, background: isActive ? "rgba(99,102,241,0.12)" : "transparent", cursor: "pointer", fontFamily: "inherit", transition: "all 0.2s" }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                                            <span style={{ fontSize: 14 }}>{phase.icon}</span>
                                            <span style={{ fontSize: 11, color: isActive ? "#a5b4fc" : "#64748b", fontWeight: 600 }}>Phase {phase.id}</span>
                                            {prog === 100 && <span style={{ marginLeft: "auto", color: "#22c55e", fontSize: 12 }}>✓</span>}
                                        </div>
                                        <div style={{ fontSize: 11, color: isActive ? "#e2e8f0" : "#475569", marginBottom: 6, lineHeight: 1.3 }}>{phase.name}</div>
                                        <div style={{ fontSize: 10, color: "#334155", marginBottom: 4 }}>{phase.duration}</div>
                                        <div style={{ height: 3, background: "#1e293b", borderRadius: 2, overflow: "hidden" }}>
                                            <div style={{ width: `${prog}%`, height: "100%", background: prog === 100 ? "#22c55e" : "#6366f1", transition: "width 0.4s ease" }} />
                                        </div>
                                        <div style={{ fontSize: 10, color: "#475569", marginTop: 3 }}>{prog}% done</div>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Task Panel */}
                        <div>
                            {migration.phases.filter(p => p.id === activePhase).map(phase => (
                                <div key={phase.id}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
                                        <span style={{ fontSize: 24 }}>{phase.icon}</span>
                                        <div>
                                            <div style={{ fontFamily: "Syne,sans-serif", fontSize: 18, fontWeight: 700, color: "#e2e8f0" }}>Phase {phase.id}: {phase.name}</div>
                                            <div style={{ fontSize: 11, color: "#475569" }}>{phase.duration} · {phase.tasks.length} tasks</div>
                                        </div>
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                        {phase.tasks.map((task, idx) => {
                                            const done = completedTasks[task.id];
                                            const expanded = expandedTask === task.id;
                                            return (
                                                <div key={task.id} style={{ borderRadius: 8, border: `1px solid ${done ? "rgba(34,197,94,0.3)" : "#1e293b"}`, background: done ? "rgba(34,197,94,0.04)" : "transparent", overflow: "hidden" }}>
                                                    <div className="task-row"
                                                        style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 14px", cursor: "pointer", transition: "background 0.2s" }}
                                                        onClick={() => task.cmd && setExpandedTask(expanded ? null : task.id)}>
                                                        <div
                                                            onClick={e => { e.stopPropagation(); toggleTask(task.id); }}
                                                            style={{ width: 18, height: 18, borderRadius: 4, border: `2px solid ${done ? "#22c55e" : "#334155"}`, background: done ? "#22c55e" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1, cursor: "pointer", transition: "all 0.2s" }}>
                                                            {done && <span style={{ color: "#0a0e1a", fontSize: 11, fontWeight: 700 }}>✓</span>}
                                                        </div>
                                                        <div style={{ flex: 1 }}>
                                                            <div style={{ fontSize: 13, color: done ? "#475569" : "#cbd5e1", textDecoration: done ? "line-through" : "none", lineHeight: 1.4 }}>
                                                                <span style={{ color: "#334155", marginRight: 6 }}>{String(idx + 1).padStart(2, "0")}.</span>
                                                                {task.text}
                                                            </div>
                                                        </div>
                                                        {task.cmd && (
                                                            <span style={{ fontSize: 10, color: "#475569", background: "#1e293b", padding: "2px 8px", borderRadius: 4, flexShrink: 0 }}>
                                                                {expanded ? "▲ hide" : "▼ cmd"}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {expanded && task.cmd && (
                                                        <div style={{ padding: "0 14px 14px 44px" }}>
                                                            <div className="cmd-block">{task.cmd}</div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* RULE MAP TAB */}
                {activeTab === "rulemap" && (
                    <div className="slide-in">
                        <div style={{ marginBottom: 16, fontSize: 12, color: "#475569" }}>
                            Rule-by-rule mapping from <span style={{ color: migration.fromColor }}>{migration.from}</span> → <span style={{ color: migration.toColor }}>{migration.to}</span>. Use as your migration register.
                        </div>
                        <div style={{ border: "1px solid #1e293b", borderRadius: 10, overflow: "hidden" }}>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 110px", background: "#0f172a", padding: "10px 16px", fontSize: 10, color: "#475569", letterSpacing: "0.1em", textTransform: "uppercase", borderBottom: "1px solid #1e293b" }}>
                                <div>{migration.from} Rule</div>
                                <div>{migration.to} Equivalent</div>
                                <div>Type</div>
                            </div>
                            {migration.ruleMapping.map((row, i) => (
                                <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 110px", padding: "12px 16px", borderBottom: i < migration.ruleMapping.length - 1 ? "1px solid #0f172a" : "none", background: i % 2 === 0 ? "transparent" : "rgba(255,255,255,0.01)" }}>
                                    <div style={{ fontSize: 12, color: migration.fromColor === "#4285F4" ? "#60a5fa" : migration.fromColor === "#0078D4" ? "#38bdf8" : migration.fromColor === "#e11d48" ? "#f87171" : "#fbbf24", fontFamily: "inherit" }}>{row.from}</div>
                                    <div style={{ fontSize: 12, color: "#60a5fa" }}>{row.to}</div>
                                    <div>
                                        <span style={{
                                            fontSize: 10, padding: "2px 8px", borderRadius: 4, fontWeight: 600,
                                            background: row.status === "direct" ? "rgba(34,197,94,0.15)" : row.status === "partial" ? "rgba(251,191,36,0.15)" : "rgba(239,68,68,0.15)",
                                            color: row.status === "direct" ? "#22c55e" : row.status === "partial" ? "#fbbf24" : "#ef4444"
                                        }}>
                                            {row.status === "direct" ? "✓ DIRECT" : row.status === "partial" ? "~ PARTIAL" : "✎ MANUAL"}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div style={{ display: "flex", gap: 16, marginTop: 16, fontSize: 11, flexWrap: "wrap" }}>
                            {[["✓ DIRECT", "#22c55e", "rgba(34,197,94,0.15)", "1:1 equivalent exists"],
                            ["~ PARTIAL", "#fbbf24", "rgba(251,191,36,0.15)", "Needs adjustment"],
                            ["✎ MANUAL", "#ef4444", "rgba(239,68,68,0.15)", "Must be manually recreated"]].map(([label, color, bg, desc]) => (
                                <div key={label} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <span style={{ padding: "2px 8px", borderRadius: 4, fontSize: 10, fontWeight: 600, color, background: bg }}>{label}</span>
                                    <span style={{ color: "#475569" }}>{desc}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}