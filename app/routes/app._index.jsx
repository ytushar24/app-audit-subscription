import { useState, useEffect } from "react";
import { useLoaderData, useSubmit, useNavigation } from "react-router";
import { 
  Page, Layout, Card, Text, BlockStack, List, Badge, AppProvider, 
  InlineStack, Box, TextField, Divider, Banner, Button
} from "@shopify/polaris";
import { ExternalIcon } from "@shopify/polaris-icons";
import enTranslations from "@shopify/polaris/locales/en.json";
import "@shopify/polaris/build/esm/styles.css";
import { scanStoreFront } from "../services/scanner.server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const scanResults = await scanStoreFront(session); 
  return { scanResults, shop: session.shop };
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  await prisma.appAudit.update({
    where: { id: formData.get("id") },
    data: { monthlyCost: parseFloat(formData.get("cost")) || 0 }
  });
  return null;
};

export default function Index() {
  // Safer data access
  const loaderData = useLoaderData();
  const scanResults = loaderData?.scanResults || [];
  const shop = loaderData?.shop || "";

  const submit = useSubmit();
  const navigation = useNavigation();
  const [apps, setApps] = useState(scanResults);

  useEffect(() => { setApps(scanResults); }, [scanResults]);

  const handleCostChange = (index, newValue) => {
    const updatedApps = [...apps];
    updatedApps[index].monthlyCost = newValue;
    setApps(updatedApps);
  };

  const handleSave = (id, newCost) => {
    submit({ id: id, cost: newCost }, { method: "post" });
  };

  // NEW: Safe Link Handler
  const openUninstallPage = () => {
    if (!shop) return;
    const storeName = shop.replace('.myshopify.com', '');
    window.open(`https://admin.shopify.com/store/${storeName}/settings/apps`, '_blank');
  };

  const totalMonthlyCost = apps.reduce((total, app) => total + (parseFloat(app.monthlyCost) || 0), 0);
  const highSpenderCount = apps.filter(app => app.monthlyCost > 50).length;

  const getWeightBadge = (kb) => {
    if (kb === 0) return <Badge tone="subdued">Unknown Size</Badge>;
    if (kb < 20) return <Badge tone="success">Light ({kb.toFixed(1)} KB)</Badge>;
    return <Badge tone="critical">Heavy ({kb.toFixed(1)} KB)</Badge>;
  };

  const getSuspiciousStyle = (cost) => {
    if (parseFloat(cost) > 50) {
        return { background: "#fff4f4", borderLeft: "4px solid #d82c0d" }; 
    }
    return { background: "transparent", borderLeft: "4px solid transparent" };
  };

  return (
    <AppProvider i18n={enTranslations}>
      <Page title="App Bloat & Cost Auditor">
        <Layout>
          
          <Layout.Section>
            {highSpenderCount > 0 && (
                <Banner tone="warning" title="High Spending Detected">
                    <p>You have {highSpenderCount} apps costing over $50/month. Review them below.</p>
                </Banner>
            )}
          </Layout.Section>

          <Layout.Section>
            <Card>
                <BlockStack gap="200">
                    <Text variant="headingSm" tone="subdued">Estimated Monthly Waste</Text>
                    <Text variant="heading2xl" as="h2">${totalMonthlyCost.toFixed(2)}</Text>
                    {navigation.state === "submitting" && <Text tone="success">Saving...</Text>}
                </BlockStack>
            </Card>
          </Layout.Section>

          <Layout.Section>
            <Card>
              <BlockStack gap="500">
                <Text as="h2" variant="headingMd">Detected Apps & Performance Impact</Text>
                
                {(!apps || apps.length === 0) ? (
                  <Text tone="subdued">No external scripts found.</Text>
                ) : (
                  <List type="number">
                    {apps.map((script, index) => (
                      <List.Item key={script.id}>
                        <div style={{ ...getSuspiciousStyle(script.monthlyCost), padding: "10px", borderRadius: "4px", marginBottom: "8px" }}>
                            <InlineStack align="space-between" blockAlign="center">
                                
                                <BlockStack gap="200">
                                    <InlineStack gap="200">
                                        <Text as="span" fontWeight="bold" variant="bodyLg">{script.appName}</Text>
                                        {getWeightBadge(script.sizeKb)}
                                    </InlineStack>
                                    <Text as="p" tone="subdued" variant="bodySm">
                                        {(script.scriptUrl || "").substring(0, 40)}...
                                    </Text>
                                </BlockStack>

                                <InlineStack gap="400" blockAlign="center">
                                    <div style={{width: '120px'}}>
                                        <TextField
                                            label="Cost"
                                            labelHidden
                                            type="number"
                                            prefix="$"
                                            autoComplete="off"
                                            value={script.monthlyCost}
                                            onChange={(val) => handleCostChange(index, val)}
                                            onBlur={() => handleSave(script.id, script.monthlyCost)}
                                        />
                                    </div>
                                    
                                    {/* FIXED BUTTON: Uses onClick instead of url */}
                                    <Button 
                                        icon={ExternalIcon} 
                                        variant="plain"
                                        onClick={openUninstallPage}
                                    >
                                        Uninstall
                                    </Button>
                                </InlineStack>

                            </InlineStack>
                        </div>
                      </List.Item>
                    ))}
                  </List>
                )}
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>
      </Page>
    </AppProvider>
  );
}