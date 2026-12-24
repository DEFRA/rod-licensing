import moment from 'moment-timezone'
import { SERVICE_LOCAL_TIME } from '@defra-fish/business-rules-lib'

const TWELVE_MONTH_LICENCE_DURATION = 12

export const calculateFallbackEndDate = (permission, startDate) => {
  const { durationMagnitude, durationDesignator } = permission.permit
  const duration = moment.duration(`P${durationMagnitude}${durationDesignator.description}`)

  if (durationMagnitude === TWELVE_MONTH_LICENCE_DURATION && durationDesignator.description === 'M') {
    const localStart = moment(startDate).tz(SERVICE_LOCAL_TIME)
    const endMoment = localStart.clone().subtract(1, 'day').endOf('day').add(duration)

    if (localStart.month() === 2 && localStart.date() === 1) {
      endMoment.endOf('month')
    }

    return endMoment.toISOString()
  }

  return moment(startDate).add(duration).toISOString()
}
