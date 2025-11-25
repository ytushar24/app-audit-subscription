import { useState, useEffect } from "react";
import { useLoaderData, useSubmit, useNavigation } from "react-router";
import { 
  Page, Layout, Card, Text, BlockStack, List, Badge, AppProvider, 
  InlineStack, Box, TextField, Divider
} from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";
import "@shopify/polaris/build/esm/styles.css";
import { scanStoreFront } from "../services/scanner.server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

// 1. BACKEND LOADER
export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const scanResults = await scanStoreFront(session); 
  return { scanResults };
};

// 2. BACKEND ACTION (Handles the Saving)
export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  
  const id = formData.get("id");
  const cost = formData.get("cost");

  await prisma.appAudit.update({
    where: { id: id },
    data: { monthlyCost: parseFloat(cost) || 0 }
  });

  return null;
};

// 3. FRONTEND UI
export default function Index() {
  const { scanResults } = useLoaderData();
  const submit = useSubmit();
  const navigation = useNavigation();

  const [apps, setApps] = useState(scanResults || []);

  useEffect(() => {
    setApps(scanResults);
  }, [scanResults]);

  const handleCostChange = (index, newValue) => {
    const updatedApps = [...apps];
    updatedApps[index].monthlyCost = newValue;
    setApps(updatedApps);
  };

  const handleSave = (id, newCost) => {
    submit({ id: id, cost: newCost }, { method: "post" });
  };

  const totalMonthlyCost = apps.reduce((total, app) => {
    return total + (parseFloat(app.monthlyCost) || 0);
  }, 0);

  return (
    <AppProvider i18n={enTranslations}>
      <Page title="App Bloat & Cost Auditor">
        <Layout>
          
          <Layout.Section>
            <Card>
                <BlockStack gap="200">
                    <Text variant="headingSm" tone="subdued">Estimated Monthly Waste</Text>
                    <Text variant="heading3xl" as="h2">
                        ${totalMonthlyCost.toFixed(2)}
                    </Text>
                    {navigation.state === "submitting" && <Text tone="success">Saving...</Text>}
                </BlockStack>
            </Card>
          </Layout.Section>

          <Layout.Section>
            <Card>
              <BlockStack gap="500">
                <Text as="h2" variant="headingMd">Detected Apps</Text>
                
                {(!apps || apps.length === 0) ? (
                  <Text tone="subdued">No external scripts found.</Text>
                ) : (
                  <List type="number">
                    {apps.map((script, index) => (
                      <List.Item key={script.id}>
                        <Box paddingBlockEnd="400">
                            <InlineStack align="space-between" blockAlign="center">
                                
                                <BlockStack gap="200">
                                    <InlineStack gap="200">
                                        <Text as="span" fontWeight="bold" variant="bodyLg">
                                            {script.appName}
                                        </Text>
                                        <Badge tone="success">Identified</Badge>
                                    </InlineStack>
                                    {/* SAFELY HANDLE THE URL STRING */}
                                    <Text as="p" tone="subdued" variant="bodySm">
                                        {(script.scriptUrl || "").substring(0, 50)}...
                                    </Text>
                                </BlockStack>

                                <div style={{width: '150px'}}>
                                    <TextField
                                        label="Monthly Cost"
                                        labelHidden
                                        type="number"
                                        prefix="$"
                                        autoComplete="off"
                                        value={script.monthlyCost}
                                        onChange={(val) => handleCostChange(index, val)}
                                        onBlur={() => handleSave(script.id, script.monthlyCost)}
                                    />
                                </div>

                            </InlineStack>
                        </Box>
                        {index < apps.length - 1 && <Divider />}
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