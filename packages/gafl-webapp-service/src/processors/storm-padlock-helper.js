export const useStormPadlock = () => process.env.CHANNEL === 'telesales' && process.env.USE_STORM_PADLOCK === 'true'
