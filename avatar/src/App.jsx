import { Canvas } from "@react-three/fiber";
import { Experience } from "./components/Experience";
import { ChatInterface } from "./components/ChatInterface";
import { useState, useCallback } from "react";

function App() {
  const [speechText, setSpeechText] = useState("");

  const handleSpeak = useCallback((text) => {
    setSpeechText(text);
  }, []);

  return (
    <>
      <ChatInterface onSpeak={handleSpeak} />
      <Canvas shadows camera={{ position: [0, 0, 8], fov: 42 }}>
        <color attach="background" args={["#ececec"]} />
        <Experience speechText={speechText} />
      </Canvas>
    </>
  );
}

export default App;
