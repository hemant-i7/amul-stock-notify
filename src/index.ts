import cron from 'node-cron'
import axios from 'axios'
import { getOrCreateAmulApi } from './libs/amulApi.lib'
import { getInventoryQuantity, getProductUrl, isAvailableToPurchase } from './utils/amul.util'
import { AmulProduct } from './types/amul.types'

// Configuration
const WEBHOOK_URL = 'https://mohankadam.app.n8n.cloud/webhook/amul-stock'
const PINCODE = '400001' // Default to Mumbai, can be changed
const CHECK_INTERVAL = '* * * * *' // Every minute

// State to avoid spamming (reset every hour)
const notifiedProducts = new Set<string>()

// Reset notified products every hour
cron.schedule('0 * * * *', () => {
    console.log('Resetting notified products cache')
    notifiedProducts.clear()
})

console.log('🚀 Amul Stock Checker Lite started!')
console.log(`📍 Pincode: ${PINCODE}`)
console.log(`🔗 Webhook: ${WEBHOOK_URL}`)

// Main Job
cron.schedule(CHECK_INTERVAL, async () => {
    try {
        console.log(`[${new Date().toISOString()}] Checking stock...`)

        const amulApi = await getOrCreateAmulApi(PINCODE)
        if (!amulApi) {
            console.error('Failed to initialize Amul API')
            return
        }

        const products = await amulApi.getProteinProducts({ bypassCache: true })
        if (!products || products.length === 0) {
            console.log('No products found')
            return
        }

        const availableProducts = products.filter(p => isAvailableToPurchase(p))

        for (const product of availableProducts) {
            if (notifiedProducts.has(product.sku)) {
                continue // Already notified recently
            }

            console.log(`🔥 Stock found: ${product.name}`)

            // Send Webhook
            await axios.post(WEBHOOK_URL, {
                event: 'stock_update',
                timestamp: new Date().toISOString(),
                message: `🔥 Stock Alert: ${product.name} is available!`,
                product: {
                    name: product.name,
                    sku: product.sku,
                    url: getProductUrl(product),
                    price: product.price,
                    image: product.images?.[0]?.image,
                    inventory: getInventoryQuantity(product)
                }
            }).then(() => {
                console.log(`✅ Webhook sent for ${product.sku}`)
                notifiedProducts.add(product.sku)
            }).catch(err => {
                console.error(`❌ Failed to send webhook: ${err.message}`)
            })
        }
    } catch (err: any) {
        console.error(`Error in cron job: ${err.message}`)
    }
})
