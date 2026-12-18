import ExpoModulesCore

/**
 * SampConnect voice changer on iPhone: the effect is applied inside the call's own microphone
 * path (see SampVoiceProcessor), on the phone, with no AI, service or library.
 */
public class VoiceEffectsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SampVoiceEffects")

    Function("setParams") { (json: String) -> Bool in
      let p = SampVoiceProcessor.shared()
      p.setParamsJSON(json)
      return p.attach()
    }
  }
}
