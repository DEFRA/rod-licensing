import { CONTROLLER } from '../uri.js'

export default async (request, h) => {
  // The user may have an existing session, in which case we need to examine this for clientId
  await request.cache().initialize()
  return h.redirectWithLanguageCode(CONTROLLER.uri)
}
