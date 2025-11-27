import { IUser } from '@/models/user.model'
import { sendMessageQueue } from '@/queues/broadcast.queue'
import axios from 'axios'
import { emojis } from '@/utils/emoji.util'

export interface NotificationPayload {
    user: IUser
    message: string
    product: {
        name: string
        sku: string
        url?: string
        price?: number
        image?: string
        inventory?: number
    }
    extra?: any
}

export const sendNotification = async (payload: NotificationPayload) => {
    const { user, message, extra, product } = payload
    const method = user.settings?.notificationMethod || 'telegram'
    const webhookUrl = user.settings?.webhookUrl

    const promises = []

    // Telegram Notification
    if (method === 'telegram' || method === 'both') {
        if (user.tgId) {
            promises.push(
                new Promise<void>((resolve, reject) => {
                    sendMessageQueue({
                        chatId: user.tgId!,
                        text: message,
                        extra: extra,
                        onComplete: (err) => {
                            if (err) {
                                console.error(
                                    `Failed to send Telegram message to user ${user.tgId}: ${err.message}`
                                )
                                reject(err)
                            } else {
                                resolve()
                            }
                        }
                    })
                })
            )
        }
    }

    // Webhook Notification
    if (method === 'webhook' || method === 'both') {
        if (webhookUrl) {
            console.log(`Sending webhook to ${webhookUrl}`)
            promises.push(
                axios
                    .post(webhookUrl, {
                        event: 'stock_update',
                        timestamp: new Date().toISOString(),
                        message,
                        product,
                        userId: user.tgId || 'unknown'
                    })
                    .then(() => {
                        console.log(`${emojis.checkMark} Webhook sent to ${webhookUrl}`)
                    })
                    .catch((err) => {
                        console.error(
                            `${emojis.crossMark} Failed to send webhook to ${webhookUrl}: ${err.message}`
                        )
                        throw err
                    })
            )
        }
    }

    const results = await Promise.allSettled(promises)
    const anySuccess = results.some((r) => r.status === 'fulfilled')
    if (!anySuccess && promises.length > 0) {
        throw new Error('All notification methods failed')
    }
}
