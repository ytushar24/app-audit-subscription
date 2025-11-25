import * as cheerio from "cheerio";
import prisma from "../db.server";

export async function scanStoreFront(session) {
  console.log("🔍 STARTING SMART SYNC SCAN...");

  try {
    const shop = session.shop;
    const token = session.accessToken;

    if (!shop || !token) return [];

    // --- PART 1: THE SCAN (Fetch from Shopify) ---
    const themeResponse = await fetch(`https://${shop}/admin/api/2024-04/themes.json`, {
      headers: { "X-Shopify-Access-Token": token }
    });
    const themeData = await themeResponse.json();
    const mainTheme = themeData.themes?.find(t => t.role === 'main');

    if (!mainTheme) return [];

    const assetUrl = `https://${shop}/admin/api/2024-04/themes/${mainTheme.id}/assets.json?asset[key]=layout/theme.liquid`;
    const assetResponse = await fetch(assetUrl, {
      headers: { "X-Shopify-Access-Token": token }
    });
    const assetData = await assetResponse.json();
    const html = assetData.asset?.value;

    if (!html) return [];

    const $ = cheerio.load(html);
    const findings = [];

    $("script").each((i, element) => {
      const src = $(element).attr("src");
      if (src && src.startsWith("http")) {
        let detectedName = "Unknown Script";
        if (src.includes("cdn.shopify.com")) return; 
        
        if (src.includes("klaviyo")) detectedName = "Klaviyo (Email)";
        if (src.includes("yotpo")) detectedName = "Yotpo (Reviews)";
        if (src.includes("privy")) detectedName = "Privy (Popups)";
        if (src.includes("facebook")) detectedName = "Facebook Pixel";
        
        findings.push({ src, name: detectedName });
      }
    });

    // --- PART 2: SMART SYNC (The Fix) ---
    // Instead of deleting everything, we check line-by-line.

    for (const script of findings) {
      // 1. Try to find if we already saved this script
      const existingRecord = await prisma.appAudit.findFirst({
        where: { 
            shop: shop,
            scriptUrl: script.src
        }
      });

      if (existingRecord) {
        // A. IT EXISTS: Update the name (just in case), but DO NOT touch the cost!
        await prisma.appAudit.update({
            where: { id: existingRecord.id },
            data: { 
                appName: script.name,
                status: "active" 
            }
        });
      } else {
        // B. IT IS NEW: Create it with $0
        await prisma.appAudit.create({
          data: {
            shop: shop,
            appName: script.name,
            scriptUrl: script.src,
            status: "active",
            monthlyCost: 0
          }
        });
      }
    }

    // --- PART 3: RETURN DB RECORDS ---
    const savedRecords = await prisma.appAudit.findMany({
        where: { shop: shop }
    });

    return savedRecords;

  } catch (error) {
    console.error("❌ CRITICAL ERROR:", error);
    return [];
  }
}