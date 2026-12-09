package normalizer

import "strings"

var aliasMap = map[string]string{
	"app service":                     "Azure App Service",
	"azure app service":              "Azure App Service",
	"web apps":                       "Azure App Service",
	"azure web apps":                 "Azure App Service",
	"functions":                      "Azure Functions",
	"azure functions":                "Azure Functions",
	"storage":                        "Azure Storage",
	"azure storage":                  "Azure Storage",
	"storage accounts":               "Azure Storage",
	"blob storage":                   "Azure Blob Storage",
	"azure blob storage":             "Azure Blob Storage",
	"table storage":                  "Azure Table Storage",
	"queue storage":                  "Azure Queue Storage",
	"file storage":                   "Azure Files",
	"azure files":                    "Azure Files",
	"key vault":                      "Azure Key Vault",
	"azure key vault":                "Azure Key Vault",
	"keyvault":                       "Azure Key Vault",
	"sql database":                   "Azure SQL Database",
	"azure sql database":             "Azure SQL Database",
	"azure sql":                      "Azure SQL Database",
	"cosmos db":                      "Azure Cosmos DB",
	"azure cosmos db":                "Azure Cosmos DB",
	"cosmosdb":                       "Azure Cosmos DB",
	"virtual network":                "Azure Virtual Network",
	"azure virtual network":          "Azure Virtual Network",
	"vnet":                           "Azure Virtual Network",
	"load balancer":                  "Azure Load Balancer",
	"azure load balancer":            "Azure Load Balancer",
	"application gateway":            "Azure Application Gateway",
	"azure application gateway":      "Azure Application Gateway",
	"azure firewall":                 "Azure Firewall",
	"firewall":                       "Azure Firewall",
	"virtual machines":               "Azure Virtual Machines",
	"azure virtual machines":         "Azure Virtual Machines",
	"vm":                             "Azure Virtual Machines",
	"vms":                            "Azure Virtual Machines",
	"azure active directory":         "Microsoft Entra ID",
	"azure ad":                       "Microsoft Entra ID",
	"aad":                            "Microsoft Entra ID",
	"entra id":                       "Microsoft Entra ID",
	"microsoft entra id":             "Microsoft Entra ID",
	// The source PDF misspells "Free" as "Fee" on the Azure Government row;
	// without this alias that row publishes apart from the Azure one.
	"microsoft entra id (fee and premium p1 + p2)": "Microsoft Entra ID (Free and Premium P1 + P2)",
	"cognitive search":               "Azure AI Search",
	"azure cognitive search":         "Azure AI Search",
	"azure search":                   "Azure AI Search",
	"azure ai search":                "Azure AI Search",
	"ai search":                      "Azure AI Search",
	"monitor":                        "Azure Monitor",
	"azure monitor":                  "Azure Monitor",
	"log analytics":                  "Azure Log Analytics",
	"azure log analytics":            "Azure Log Analytics",
	"application insights":           "Azure Application Insights",
	"azure application insights":     "Azure Application Insights",
	"container instances":            "Azure Container Instances",
	"azure container instances":      "Azure Container Instances",
	"aci":                            "Azure Container Instances",
	"kubernetes service":             "Azure Kubernetes Service",
	"azure kubernetes service":       "Azure Kubernetes Service",
	"aks":                            "Azure Kubernetes Service",
	"azure arc enabled kubernetes":   "Azure Arc-enabled Kubernetes",
	"azure arc-enabled kubernetes":   "Azure Arc-enabled Kubernetes",
	"arc enabled kubernetes":         "Azure Arc-enabled Kubernetes",
	"arc-enabled kubernetes":         "Azure Arc-enabled Kubernetes",
	"service bus":                    "Azure Service Bus",
	"azure service bus":              "Azure Service Bus",
	"event hubs":                     "Azure Event Hubs",
	"azure event hubs":               "Azure Event Hubs",
	"event grid":                     "Azure Event Grid",
	"azure event grid":               "Azure Event Grid",
	"azure devops":                   "Azure DevOps",
	"devops":                         "Azure DevOps",
	"azure backup":                   "Azure Backup",
	"backup":                         "Azure Backup",
	"azure site recovery":            "Azure Site Recovery",
	"site recovery":                  "Azure Site Recovery",
	"azure dns":                      "Azure DNS",
	"dns":                            "Azure DNS",
	"azure cdn":                      "Azure CDN",
	"cdn":                            "Azure CDN",
}

// Normalize maps raw Azure service names to their canonical form.
func Normalize(rawName string) string {
	if strings.TrimSpace(rawName) == "" {
		return rawName
	}

	// Collapse whitespace
	fields := strings.Fields(rawName)
	cleaned := strings.Join(fields, " ")

	// Check alias map (case-insensitive)
	lower := strings.ToLower(cleaned)
	if canonical, ok := aliasMap[lower]; ok {
		return canonical
	}

	// If it doesn't start with "Azure " or "Microsoft ", prepend "Azure "
	if !strings.HasPrefix(strings.ToLower(cleaned), "azure ") &&
		!strings.HasPrefix(strings.ToLower(cleaned), "microsoft ") {
		return "Azure " + cleaned
	}

	return cleaned
}
