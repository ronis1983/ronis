import "dotenv/config";

export const config = {
  port: Number(process.env.PORT || 3000),
  dataDir: process.env.DATA_DIR || "./data",

  whatsapp: {
    token: process.env.WHATSAPP_TOKEN,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN,
    appSecret: process.env.WHATSAPP_APP_SECRET,
    apiVersion: process.env.WHATSAPP_API_VERSION || "v21.0",
  },

  ownerPhone: process.env.OWNER_PHONE || "",
  businessName: process.env.BUSINESS_NAME || "סטודיו לעיצוב אלבומים",

  // הכתובת הציבורית של השרת (לקישורי העלאה), למשל https://my-album-bot.onrender.com
  publicUrl: (process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/$/, ""),
  // סוד לחתימת קישורי ההעלאה (מחרוזת אקראית ארוכה)
  uploadSecret: process.env.UPLOAD_SECRET || "change-me",

  album: {
    // גודל דאבל-ספרד (שני עמודים פתוחים) בס"מ. ברירת מחדל: אלבום 30x30
    spreadWidthCm: Number(process.env.ALBUM_SPREAD_WIDTH_CM || 60),
    spreadHeightCm: Number(process.env.ALBUM_SPREAD_HEIGHT_CM || 30),
    // רזולוציה: 100 מספיק לתצוגה מקדימה בוואטסאפ, 300 לדפוס
    dpi: Number(process.env.ALBUM_DPI || 100),
    // רזולוציית הקובץ הסופי לדפוס, שנוצר כשהלקוח מאשר
    printDpi: Number(process.env.ALBUM_PRINT_DPI || 300),
    maxPhotos: Number(process.env.ALBUM_MAX_PHOTOS || 100),
  },
};
