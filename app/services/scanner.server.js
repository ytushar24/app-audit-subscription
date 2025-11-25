import * as cheerio from "cheerio";
import prisma from "../db.server";

export async function scanStoreFront(session) {
  console.log("🔍 STARTING HEAVY/LIGHT SCAN...");

  try {
    const shop = session.shop;
    const token = session.accessToken;

    if (!shop || !token) return [];

    // --- PART 1: THE SCAN ---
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

    // We need to use an async loop to fetch sizes
    const scripts = $("script").toArray();

    for (const element of scripts) {
      const src = $(element).attr("src");
      
      if (src && src.startsWith("http") && !src.includes("cdn.shopify.com")) {
        let detectedName = "Unknown Script";
        if (src.includes("klaviyo")) detectedName = "Klaviyo (Email)";
        if (src.includes("yotpo")) detectedName = "Yotpo (Reviews)";
        if (src.includes("privy")) detectedName = "Privy (Popups)";
        if (src.includes("facebook")) detectedName = "Facebook Pixel";

        // --- PART 2: CHECK FILE SIZE (New Logic) ---
        let sizeKb = 0;
        try {
            // We verify the script exists and get its size
            const sizeResponse = await fetch(src, { method: 'HEAD' });
            const bytes = sizeResponse.headers.get('content-length');
            if (bytes) {
                sizeKb = (parseInt(bytes) / 1024); // Convert Bytes to KB
            }
        } catch (e) {
            console.log(`Could not measure size for ${src}`);
        }
        
        findings.push({ src, name: detectedName, sizeKb });
      }
    }

    // --- PART 3: SMART SYNC ---
    for (const script of findings) {
      const existingRecord = await prisma.appAudit.findFirst({
        where: { shop: shop, scriptUrl: script.src }
      });

      if (existingRecord) {
        // Update size if it changed
        await prisma.appAudit.update({
            where: { id: existingRecord.id },
            data: { 
                appName: script.name,
                sizeKb: script.sizeKb // Save the new size
            }
        });
      } else {
        await prisma.appAudit.create({
          data: {
            shop: shop,
            appName: script.name,
            scriptUrl: script.src,
            status: "active",
            monthlyCost: 0,
            sizeKb: script.sizeKb // Save the new size
          }
        });
      }
    }

    return await prisma.appAudit.findMany({ where: { shop: shop } });

  } catch (error) {
    console.error("❌ CRITICAL ERROR:", error);
    return [];
  }
}