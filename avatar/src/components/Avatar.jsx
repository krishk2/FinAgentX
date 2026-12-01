import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useGraph, useLoader } from "@react-three/fiber";
import { useFBX, useGLTF, useAnimations } from "@react-three/drei";
import { SkeletonUtils } from "three-stdlib";

export function Avatar(props) {
  const group = useRef();

  // 1. Load Model
  const { scene } = useGLTF("/models/69354a9ce2361734f91fd908.glb");
  const clone = useMemo(() => SkeletonUtils.clone(scene), [scene]);
  const { nodes, materials } = useGraph(clone);

  // 2. Load Animations
  const idle = useFBX("/animations/Idle.fbx").animations[0];
  const bow = useFBX("/animations/Quick Formal Bow.fbx").animations[0];
  const nod = useFBX("/animations/Thoughtful Head Shake.fbx").animations[0];

  idle.name = "Idle";
  bow.name = "Bow";
  nod.name = "Nod";

  const { actions } = useAnimations([idle, bow, nod], group);
  const [animation, setAnimation] = useState("Idle");

  // 3. Handle Real-time TTS
  const [voice, setVoice] = useState(null);

  // Load Voice Robustly
  useEffect(() => {
    const loadVoice = () => {
      const voices = window.speechSynthesis.getVoices();
      // Prioritize Google/Zira female voices
      const fVoice = voices.find(v =>
        v.name.includes("Google US English") ||
        v.name.includes("Zira") ||
        v.name.includes("Female")
      );
      setVoice(fVoice || voices[0]);
    };

    loadVoice();
    window.speechSynthesis.onvoiceschanged = loadVoice;

    return () => { window.speechSynthesis.onvoiceschanged = null; };
  }, []);

  // 5. Lip Sync / Face Morph
  const mouthOpenRef = useRef(0);

  useEffect(() => {
    // Only speak if we have text AND a loaded voice (if possible) or at least tried loading
    if (props.speechText && voice) {
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(props.speechText);
      utterance.voice = voice;

      utterance.onstart = () => {
        setAnimation("Idle");
      };

      // Pulse mouth on every word/boundary
      utterance.onboundary = (event) => {
        // Open mouth to random extent for variety
        mouthOpenRef.current = 0.5 + Math.random() * 0.5;
      };

      window.speechSynthesis.speak(utterance);
    }
  }, [props.speechText, voice]);

  // 4. Animation Controller
  useEffect(() => {
    const actionName = actions[animation] ? animation : "Idle";
    const action = actions[actionName];
    if (action) {
      action.reset().fadeIn(0.5).play();
    }
    return () => action?.fadeOut(0.5);
  }, [animation, actions]);

  useFrame((state, delta) => {
    const isSpeaking = window.speechSynthesis.speaking;
    const morphTarget = "viseme_aa";

    const headDict = nodes.Wolf3D_Head.morphTargetDictionary;
    const teethDict = nodes.Wolf3D_Teeth.morphTargetDictionary;

    // Apply to mesh
    if (headDict[morphTarget] !== undefined && teethDict[morphTarget] !== undefined) {
      if (isSpeaking) {
        const time = state.clock.getElapsedTime();
        // Sine wave oscillation (Robust fallback)
        const openAmount = (Math.sin(time * 15) + 1) * 0.35;

        nodes.Wolf3D_Head.morphTargetInfluences[headDict[morphTarget]] = openAmount;
        nodes.Wolf3D_Teeth.morphTargetInfluences[teethDict[morphTarget]] = openAmount;
      } else {
        nodes.Wolf3D_Head.morphTargetInfluences[headDict[morphTarget]] = 0;
        nodes.Wolf3D_Teeth.morphTargetInfluences[teethDict[morphTarget]] = 0;
      }
    }
  });

  return (
    <group ref={group} {...props} dispose={null}>
      <primitive object={nodes.Hips} />
      <skinnedMesh geometry={nodes.Wolf3D_Hair.geometry} material={materials.Wolf3D_Hair} skeleton={nodes.Wolf3D_Hair.skeleton} />
      <skinnedMesh geometry={nodes.Wolf3D_Outfit_Top.geometry} material={materials.Wolf3D_Outfit_Top} skeleton={nodes.Wolf3D_Outfit_Top.skeleton} />
      <skinnedMesh geometry={nodes.Wolf3D_Outfit_Bottom.geometry} material={materials.Wolf3D_Outfit_Bottom} skeleton={nodes.Wolf3D_Outfit_Bottom.skeleton} />
      <skinnedMesh geometry={nodes.Wolf3D_Outfit_Footwear.geometry} material={materials.Wolf3D_Outfit_Footwear} skeleton={nodes.Wolf3D_Outfit_Footwear.skeleton} />
      <skinnedMesh geometry={nodes.Wolf3D_Body.geometry} material={materials.Wolf3D_Body} skeleton={nodes.Wolf3D_Body.skeleton} />
      <skinnedMesh geometry={nodes.EyeLeft.geometry} material={materials.Wolf3D_Eye} skeleton={nodes.EyeLeft.skeleton} morphTargetInfluences={nodes.EyeLeft.morphTargetInfluences} morphTargetDictionary={nodes.EyeLeft.morphTargetDictionary} />
      <skinnedMesh geometry={nodes.EyeRight.geometry} material={materials.Wolf3D_Eye} skeleton={nodes.EyeRight.skeleton} morphTargetInfluences={nodes.EyeRight.morphTargetInfluences} morphTargetDictionary={nodes.EyeRight.morphTargetDictionary} />
      <skinnedMesh geometry={nodes.Wolf3D_Head.geometry} material={materials.Wolf3D_Skin} skeleton={nodes.Wolf3D_Head.skeleton} morphTargetInfluences={nodes.Wolf3D_Head.morphTargetInfluences} morphTargetDictionary={nodes.Wolf3D_Head.morphTargetDictionary} />
      <skinnedMesh geometry={nodes.Wolf3D_Teeth.geometry} material={materials.Wolf3D_Teeth} skeleton={nodes.Wolf3D_Teeth.skeleton} morphTargetInfluences={nodes.Wolf3D_Teeth.morphTargetInfluences} morphTargetDictionary={nodes.Wolf3D_Teeth.morphTargetDictionary} />
    </group>
  );
}

useGLTF.preload("/models/69354a9ce2361734f91fd908.glb");
