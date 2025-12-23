import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface ProposalData {
  id: number;
  name: string;
  sentiment: string;
  prediction: string;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
  encryptedValueHandle?: string;
  color: string;
}

interface SentimentChart {
  positive: number;
  neutral: number;
  negative: number;
  prediction: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [proposals, setProposals] = useState<ProposalData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingProposal, setCreatingProposal] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newProposalData, setNewProposalData] = useState({ name: "", sentiment: "", prediction: "" });
  const [selectedProposal, setSelectedProposal] = useState<ProposalData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ sentiment: number | null; prediction: number | null }>({ sentiment: null, prediction: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sentimentChart, setSentimentChart] = useState<SentimentChart>({ positive: 0, neutral: 0, negative: 0, prediction: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setProposals([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const proposalsList: ProposalData[] = [];
      let positive = 0;
      let neutral = 0;
      let negative = 0;
      let totalPrediction = 0;
      let count = 0;
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const sentiment = parseInt(businessId.split('-')[1]) % 3;
          const sentimentText = ["Positive", "Neutral", "Negative"][sentiment];
          const prediction = Number(businessData.decryptedValue) || 0;
          const colors = ["#FF6B8B", "#6B5BFF", "#5BE3FF", "#8BFF6B", "#FFD56B"];
          
          proposalsList.push({
            id: parseInt(businessId.replace('proposal-', '')) || Date.now(),
            name: businessData.name,
            sentiment: sentimentText,
            prediction: prediction + "%",
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            color: colors[Math.floor(Math.random() * colors.length)]
          });

          if (sentimentText === "Positive") positive++;
          if (sentimentText === "Neutral") neutral++;
          if (sentimentText === "Negative") negative++;
          totalPrediction += prediction;
          count++;
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setProposals(proposalsList);
      setSentimentChart({
        positive: proposalsList.length > 0 ? Math.round((positive / proposalsList.length) * 100) : 0,
        neutral: proposalsList.length > 0 ? Math.round((neutral / proposalsList.length) * 100) : 0,
        negative: proposalsList.length > 0 ? Math.round((negative / proposalsList.length) * 100) : 0,
        prediction: count > 0 ? Math.round(totalPrediction / count) : 0
      });
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setProposals([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Wait for FHEVM initialization" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createProposal = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingProposal(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating proposal with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const predictionValue = parseInt(newProposalData.prediction) || 0;
      const businessId = `proposal-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, predictionValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newProposalData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        0,
        "DAO Proposal"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Confirming..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Proposal created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewProposalData({ name: "", sentiment: "", prediction: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingProposal(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (contract) {
        const isAvailable = await contract.isAvailable();
        if (isAvailable) {
          setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
          setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
        }
      }
    } catch (error) {
      setTransactionStatus({ visible: true, status: "error", message: "Availability check failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const filteredProposals = proposals.filter(proposal => 
    proposal.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    proposal.sentiment.toLowerCase().includes(searchQuery.toLowerCase()) ||
    proposal.creator.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading FHE Sentiment Pulse...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="background-gradient"></div>
      <header className="app-header">
        <div className="logo-section">
          <div className="pulse-icon">✨</div>
          <h1 className="logo-text">PulseFHE DAO</h1>
          <div className="tagline">Private Sentiment Analysis</div>
        </div>
        
        <div className="header-controls">
          <div className="search-container">
            <input 
              type="text" 
              placeholder="Search proposals..." 
              className="search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <div className="search-icon">🔍</div>
          </div>
          
          <button 
            onClick={handleCreateClick} 
            className={`create-btn pulse ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM loading" : ""}
          >
            + New Proposal
          </button>
          
          <button 
            onClick={handleCheckAvailability} 
            className="availability-btn"
          >
            Check Contract
          </button>
          
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to initialize FHE and enable encryption
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal glass">
            <div className="modal-header">
              <h2>Connect Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Connection Required</h3>
              <p>To perform FHE operations:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Wallet</h4>
                    <p>Use the button in top right</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE</h4>
                    <p>Automatic initialization</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">3</div>
                  <div className="step-content">
                    <h4>Start Interacting</h4>
                    <p>Create and decrypt proposals</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <main className="main-content">
        <div className="dashboard-section">
          <div className="dashboard-header">
            <h2>Sentiment Dashboard</h2>
            <div className="stats-grid">
              <div className="stat-card glass">
                <div className="stat-icon">📈</div>
                <div className="stat-value">{proposals.length}</div>
                <div className="stat-label">Total Proposals</div>
              </div>
              
              <div className="stat-card glass">
                <div className="stat-icon">✅</div>
                <div className="stat-value">{proposals.filter(p => p.isVerified).length}/{proposals.length}</div>
                <div className="stat-label">Verified</div>
              </div>
              
              <div className="stat-card glass">
                <div className="stat-icon">😊</div>
                <div className="stat-value">{sentimentChart.positive}%</div>
                <div className="stat-label">Positive</div>
              </div>
              
              <div className="stat-card glass">
                <div className="stat-icon">🎯</div>
                <div className="stat-value">{sentimentChart.prediction}%</div>
                <div className="stat-label">Avg Prediction</div>
              </div>
            </div>
          </div>
          
          <div className="chart-container glass">
            <h3>Sentiment Distribution</h3>
            <div className="sentiment-chart">
              <div className="chart-row">
                <div className="chart-label">Positive</div>
                <div className="chart-bar">
                  <div 
                    className="bar-fill positive" 
                    style={{ width: `${sentimentChart.positive}%` }}
                  >
                    <span className="bar-value">{sentimentChart.positive}%</span>
                  </div>
                </div>
              </div>
              <div className="chart-row">
                <div className="chart-label">Neutral</div>
                <div className="chart-bar">
                  <div 
                    className="bar-fill neutral" 
                    style={{ width: `${sentimentChart.neutral}%` }}
                  >
                    <span className="bar-value">{sentimentChart.neutral}%</span>
                  </div>
                </div>
              </div>
              <div className="chart-row">
                <div className="chart-label">Negative</div>
                <div className="chart-bar">
                  <div 
                    className="bar-fill negative" 
                    style={{ width: `${sentimentChart.negative}%` }}
                  >
                    <span className="bar-value">{sentimentChart.negative}%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="fhe-flow glass">
            <h3>FHE Process Flow</h3>
            <div className="flow-steps">
              <div className="flow-step">
                <div className="step-icon">1</div>
                <div className="step-content">
                  <h4>Encrypt Data</h4>
                  <p>Encrypt integer with Zama FHE</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">2</div>
                <div className="step-content">
                  <h4>Store on Chain</h4>
                  <p>Public decryptable storage</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">3</div>
                <div className="step-content">
                  <h4>Offline Decrypt</h4>
                  <p>Client-side decryption</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">4</div>
                <div className="step-content">
                  <h4>Verify On-chain</h4>
                  <p>FHE.checkSignatures</p>
                </div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="proposals-section">
          <div className="section-header">
            <h2>DAO Proposals</h2>
            <div className="header-actions">
              <button 
                onClick={loadData} 
                className="refresh-btn pulse" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          {!isConnected && (
            <div className="view-only-notice glass">
              <div className="notice-icon">👀</div>
              <div className="notice-content">
                <h4>View Only Mode</h4>
                <p>Connect wallet for full features:</p>
                <ul>
                  <li>• Create with FHE encryption</li>
                  <li>• Decrypt and verify data</li>
                  <li>• Interactive analysis</li>
                </ul>
              </div>
            </div>
          )}
          
          <div className="proposals-grid">
            {filteredProposals.length === 0 ? (
              <div className="no-proposals glass">
                <p>No proposals found</p>
                <button 
                  className={`create-btn pulse ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM loading" : ""}
                >
                  {!isConnected ? "Connect Wallet" : "Create First Proposal"}
                </button>
              </div>
            ) : filteredProposals.map((proposal, index) => (
              <div 
                className={`proposal-card glass ${selectedProposal?.id === proposal.id ? "selected" : ""} ${proposal.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedProposal(proposal)}
                style={{ borderLeftColor: proposal.color }}
              >
                <div className="card-header">
                  <div className="proposal-title">{proposal.name}</div>
                  <div className={`sentiment-badge ${proposal.sentiment.toLowerCase()}`}>
                    {proposal.sentiment}
                  </div>
                </div>
                <div className="proposal-meta">
                  <div className="meta-item">
                    <span className="meta-label">Prediction:</span>
                    <span className="meta-value">{proposal.prediction}</span>
                  </div>
                  <div className="meta-item">
                    <span className="meta-label">Created:</span>
                    <span className="meta-value">{new Date(proposal.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className="proposal-status">
                  <div className={`status-indicator ${proposal.isVerified ? "verified" : "pending"}`}>
                    {proposal.isVerified ? "✅ Verified" : "🔓 Ready"}
                  </div>
                  {proposal.isVerified && proposal.decryptedValue && (
                    <div className="verified-value">Value: {proposal.decryptedValue}</div>
                  )}
                </div>
                <div className="proposal-creator">{proposal.creator.substring(0, 6)}...{proposal.creator.substring(38)}</div>
              </div>
            ))}
          </div>
        </div>
      </main>
      
      {showCreateModal && (
        <ModalCreateProposal 
          onSubmit={createProposal} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingProposal} 
          proposalData={newProposalData} 
          setProposalData={setNewProposalData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedProposal && (
        <ProposalDetailModal 
          proposal={selectedProposal} 
          onClose={() => { 
            setSelectedProposal(null); 
            setDecryptedData({ sentiment: null, prediction: null }); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(`proposal-${selectedProposal.id}`)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content glass">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateProposal: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  proposalData: any;
  setProposalData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, proposalData, setProposalData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'prediction') {
      const intValue = value.replace(/[^\d]/g, '');
      setProposalData({ ...proposalData, [name]: intValue });
    } else {
      setProposalData({ ...proposalData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-proposal-modal glass">
        <div className="modal-header">
          <h2>New Proposal</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Prediction value encrypted with Zama FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Proposal Name *</label>
            <input 
              type="text" 
              name="name" 
              value={proposalData.name} 
              onChange={handleChange} 
              placeholder="Proposal name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Sentiment</label>
            <input 
              type="text" 
              name="sentiment" 
              value={proposalData.sentiment} 
              onChange={handleChange} 
              placeholder="Sentiment..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Prediction Value (Integer) *</label>
            <input 
              type="number" 
              name="prediction" 
              value={proposalData.prediction} 
              onChange={handleChange} 
              placeholder="Prediction value..." 
              step="1"
              min="0"
              max="100"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !proposalData.name || !proposalData.prediction} 
            className="submit-btn pulse"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create"}
          </button>
        </div>
      </div>
    </div>
  );
};

const ProposalDetailModal: React.FC<{
  proposal: ProposalData;
  onClose: () => void;
  decryptedData: { sentiment: number | null; prediction: number | null };
  setDecryptedData: (value: { sentiment: number | null; prediction: number | null }) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ proposal, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    
    if (!isFhevmInitialized) {
      return;
    }
    
    if (decryptedData.prediction !== null) { 
      setDecryptedData({ sentiment: null, prediction: null }); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData({ sentiment: decrypted, prediction: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="proposal-detail-modal glass">
        <div className="modal-header">
          <h2>Proposal Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="proposal-info">
            <div className="info-item">
              <span>Proposal:</span>
              <strong>{proposal.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{proposal.creator.substring(0, 6)}...{proposal.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(proposal.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Public Sentiment:</span>
              <strong>{proposal.sentiment}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Prediction</h3>
            
            <div className="data-row">
              <div className="data-label">Prediction Value:</div>
              <div className="data-value">
                {proposal.isVerified && proposal.decryptedValue ? 
                  `${proposal.decryptedValue}% (Verified)` : 
                  decryptedData.prediction !== null ? 
                  `${decryptedData.prediction}% (Local)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet"
                >
                  🔐 Connect
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Initializing"
                >
                  ⏳ Loading
                </button>
              ) : (
                <button 
                  className={`decrypt-btn pulse ${(proposal.isVerified || decryptedData.prediction !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Verifying"
                  ) : proposal.isVerified ? (
                    "✅ Verified"
                  ) : decryptedData.prediction !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Verify"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Process</strong>
                <p>Data encrypted on-chain. Verify to perform offline decryption and on-chain verification.</p>
                {!isConnected && (
                  <p className="fhe-warning">Connect wallet for decryption</p>
                )}
                {isConnected && !isFhevmInitialized && (
                  <p className="fhe-warning">FHEVM initializing...</p>
                )}
              </div>
            </div>
          </div>
          
          {(proposal.isVerified || decryptedData.prediction !== null) && (
            <div className="analysis-section">
              <h3>Analysis</h3>
              
              <div className="prediction-display">
                <div className="prediction-value">
                  {proposal.isVerified ? 
                    proposal.decryptedValue : 
                    decryptedData.prediction
                  }%
                </div>
                <div className="prediction-label">Pass Prediction</div>
              </div>
              
              <div className="status-badges">
                <div className={`status-badge ${proposal.sentiment.toLowerCase()}`}>
                  {proposal.sentiment}
                </div>
                <div className={`status-badge ${proposal.isVerified ? 'verified' : 'local'}`}>
                  {proposal.isVerified ? 'Verified' : 'Local'}
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!proposal.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn pulse"
            >
              {isDecrypting ? "Verifying..." : "Verify"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;