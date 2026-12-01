import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

export const ChatInterface = ({ onSpeak }) => {
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState("");
    const [isRecording, setIsRecording] = useState(false);
    const [meta, setMeta] = useState({ stage: "intro", emotion: "neutral" });
    const [status, setStatus] = useState("Connecting...");
    const socketRef = useRef(null);
    const chatEndRef = useRef(null);

    // Initialize Session ID
    const sessionId = React.useMemo(() => {
        const params = new URLSearchParams(window.location.search);
        return params.get("session_id") || "session_" + Math.floor(Math.random() * 100000);
    }, []);

    useEffect(() => {
        socketRef.current = io(BACKEND_URL);

        socketRef.current.on("connect", () => {
            setStatus("Connected");
            socketRef.current.emit("join_session", sessionId);
        });

        socketRef.current.on("connect_error", (err) => {
            console.error("Connection Error:", err);
            setStatus(`Error: ${err.message}`);
        });

        socketRef.current.on("agent_thought", (data) => {
            setStatus("Thinking: " + (data.message || "..."));
            if (data.emotion) setMeta(prev => ({ ...prev, emotion: data.emotion }));
        });

        socketRef.current.on("final_reply", (data) => {
            setStatus("Connected");
            addMessage(data.reply, "agent");
            if (data.stage) setMeta(prev => ({ ...prev, stage: data.stage }));
            if (data.emotion) setMeta(prev => ({ ...prev, emotion: data.emotion }));

            // Trigger generic avatar speech
            if (onSpeak) onSpeak(data.reply);
        });

        socketRef.current.on("sanction_generated", (data) => {
            // 1. Show in Chat UI
            setMessages(prev => [...prev, {
                type: 'sanction_card',
                letter: data.letter,
                sender: 'system',
                ts: Date.now()
            }]);

            // 2. Send to Parent Window (for website integration)
            window.parent.postMessage({ type: 'SANCTION_LETTER', letter: data.letter }, '*');
        });

        // Initial greeting
        addMessage("Hi, I'm FinAgentX. I can help you with loans.", "agent");
        if (onSpeak) onSpeak("Hi, I'm FinAgentX. I can help you with loans.");

        return () => {
            socketRef.current.disconnect();
        };
    }, [sessionId, onSpeak]);

    const addMessage = (text, sender) => {
        setMessages(prev => [...prev, { text, sender, ts: Date.now() }]);
    };

    const sendMessage = () => {
        if (!input.trim()) return;
        addMessage(input, "user");
        socketRef.current.emit("message", { session_id: sessionId, text: input });
        setInput("");
    };

    const handleKeyPress = (e) => {
        if (e.key === 'Enter') sendMessage();
    };

    // Auto-scroll
    useEffect(() => {
        chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages]);

    // STT
    const toggleDictation = () => {
        if (isRecording) {
            // Stop is tricky with simple API, usually works by itself or timeout
            return;
        }

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            alert("Browser does not support Speech API");
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.lang = 'en-IN';
        recognition.interimResults = false;

        recognition.onstart = () => setIsRecording(true);
        recognition.onend = () => setIsRecording(false);

        recognition.onresult = (event) => {
            const text = event.results[0][0].transcript;
            setInput(text); // Or confirm before sending
        };

        recognition.start();
    };

    return (
        <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '350px',
            height: '100%',
            background: 'rgba(255, 255, 255, 0.9)',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            zIndex: 10,
            boxShadow: '2px 0 10px rgba(0,0,0,0.1)'
        }}>
            <div style={{ marginBottom: '10px' }}>
                <h3>FinAgentX</h3>
                <p style={{ fontSize: '0.8em', color: '#666' }}>
                    Status: {status}<br />
                    Stage: {meta.stage} | Emotion: {meta.emotion}
                </p>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', marginBottom: '20px', paddingRight: '5px' }}>
                {messages.map((m, i) => (
                    <div key={i} style={{
                        background: m.sender === 'user' ? '#007bff' : (m.type === 'sanction_card' ? 'transparent' : '#e9ecef'),
                        color: m.sender === 'user' ? 'white' : 'black',
                        padding: m.type === 'sanction_card' ? 0 : '10px',
                        borderRadius: '10px',
                        marginBottom: '8px',
                        alignSelf: m.sender === 'user' ? 'flex-end' : 'flex-start',
                        maxWidth: '90%'
                    }}>
                        {m.type === 'sanction_card' ? (
                            <div style={{
                                background: 'linear-gradient(135deg, #28a745, #218838)',
                                color: 'white',
                                padding: '15px',
                                borderRadius: '12px',
                                boxShadow: '0 4px 15px rgba(0,0,0,0.2)',
                                textAlign: 'center'
                            }}>
                                <h4 style={{ margin: '0 0 10px 0' }}>🎉 Loan Sanctioned!</h4>
                                <p style={{ fontSize: '0.8rem', opacity: 0.9 }}>Your loan has been approved.</p>
                                <button
                                    onClick={() => {
                                        const blob = new Blob([m.letter], { type: "text/plain" });
                                        const url = URL.createObjectURL(blob);
                                        const a = document.createElement("a");
                                        a.href = url;
                                        a.download = "Sanction_Letter.txt";
                                        a.click();
                                        URL.revokeObjectURL(url);
                                    }}
                                    style={{
                                        marginTop: '10px',
                                        background: 'white',
                                        color: '#218838',
                                        border: 'none',
                                        padding: '8px 16px',
                                        borderRadius: '20px',
                                        cursor: 'pointer',
                                        fontWeight: 'bold'
                                    }}
                                >
                                    📄 Download Letter
                                </button>
                            </div>
                        ) : (
                            <>
                                <small style={{ display: 'block', fontSize: '0.7em', paddingBottom: '4px', opacity: 0.7 }}>
                                    {m.sender === 'user' ? 'You' : 'FinAgentX'}
                                </small>
                                {m.text}
                            </>
                        )}
                    </div>
                ))}

                {/* Typing Indicator */}
                {(status.includes("Thinking") || status.includes("Analyzing") || status.includes("Validating") || status.includes("Executing")) && (
                    <div style={{
                        background: '#e9ecef',
                        padding: '10px',
                        borderRadius: '10px',
                        marginBottom: '8px',
                        alignSelf: 'flex-start',
                        maxWidth: '90%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                    }}>
                        <style>
                            {`
                                @keyframes jump {
                                    0% { transform: translateY(0); }
                                    50% { transform: translateY(-5px); }
                                    100% { transform: translateY(0); }
                                }
                                .dot {
                                    width: 6px;
                                    height: 6px;
                                    background: #666;
                                    borderRadius: 50%;
                                    animation: jump 0.6s infinite;
                                }
                            `}
                        </style>
                        <div className="dot" style={{ animationDelay: '0s' }}></div>
                        <div className="dot" style={{ animationDelay: '0.2s' }}></div>
                        <div className="dot" style={{ animationDelay: '0.4s' }}></div>
                        <span style={{ fontSize: '0.8em', marginLeft: '5px', color: '#666' }}>{status.split(":")[0]}...</span>
                    </div>
                )}

                <div ref={chatEndRef} />
            </div>

            <div style={{ display: 'flex', gap: '5px' }}>
                <button onClick={toggleDictation} style={{
                    background: isRecording ? 'red' : '#ddd',
                    border: 'none', borderRadius: '5px', padding: '10px', cursor: 'pointer'
                }}>🎤</button>

                {/* File Upload UI */}
                <input
                    type="file"
                    id="fileInput"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                        const file = e.target.files[0];
                        if (file) {
                            // Mock Upload Flow
                            addMessage(`[System]: Uploading ${file.name}...`, "system");
                            setTimeout(() => {
                                socketRef.current.emit("file_uploaded", { filename: file.name, type: "document" });
                                addMessage(`[System]: Upload Complete.`, "system");
                            }, 1000);
                        }
                    }}
                />
                <button onClick={() => document.getElementById('fileInput').click()} style={{
                    background: '#ddd',
                    border: 'none', borderRadius: '5px', padding: '10px', cursor: 'pointer'
                }}>📎</button>

                <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyPress}
                    placeholder="Type here..."
                    style={{ flex: 1, padding: '10px', borderRadius: '5px', border: '1px solid #ddd' }}
                />
                <button onClick={sendMessage} style={{
                    background: '#007bff', color: 'white', border: 'none',
                    borderRadius: '5px', padding: '10px', cursor: 'pointer'
                }}>Send</button>
            </div>
        </div>
    );
};
