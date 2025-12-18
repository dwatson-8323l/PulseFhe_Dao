pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract PulseFhe_Dao is ZamaEthereumConfig {
    
    // Structure to store DAO proposal data
    struct ProposalData {
        string title;                    
        euint32 encryptedSentiment;        
        uint256 publicVoteCount;          
        uint256 publicCommentCount;          
        string content;            
        address proposer;               
        uint256 timestamp;             
        uint32 decryptedSentiment; 
        bool isAnalyzed; 
    }
    
    // Mapping to store proposal data by ID
    mapping(string => ProposalData) public proposalData;
    
    // Array to store all proposal IDs
    string[] public proposalIds;
    
    // Events for proposal creation and sentiment analysis
    event ProposalCreated(string indexed proposalId, address indexed proposer);
    event SentimentAnalyzed(string indexed proposalId, uint32 decryptedSentiment);
    
    constructor() ZamaEthereumConfig() {
    }
    
    // Function to create a new DAO proposal
    function createProposal(
        string calldata proposalId,
        string calldata title,
        externalEuint32 encryptedSentiment,
        bytes calldata inputProof,
        uint256 publicVoteCount,
        uint256 publicCommentCount,
        string calldata content
    ) external {
        // Check if the proposal ID already exists
        require(bytes(proposalData[proposalId].title).length == 0, "Proposal already exists");
        
        // Validate the encrypted input
        require(FHE.isInitialized(FHE.fromExternal(encryptedSentiment, inputProof)), "Invalid encrypted input");
        
        // Store the proposal data
        proposalData[proposalId] = ProposalData({
            title: title,
            encryptedSentiment: FHE.fromExternal(encryptedSentiment, inputProof),
            publicVoteCount: publicVoteCount,
            publicCommentCount: publicCommentCount,
            content: content,
            proposer: msg.sender,
            timestamp: block.timestamp,
            decryptedSentiment: 0,
            isAnalyzed: false
        });
        
        // Allow this contract to access the encrypted data
        FHE.allowThis(proposalData[proposalId].encryptedSentiment);
        
        // Make the encrypted data publicly decryptable
        FHE.makePubliclyDecryptable(proposalData[proposalId].encryptedSentiment);
        
        // Add the proposal ID to the array
        proposalIds.push(proposalId);
        
        // Emit the ProposalCreated event
        emit ProposalCreated(proposalId, msg.sender);
    }
    
    // Function to verify the decryption of the sentiment data
    function verifySentimentDecryption(
        string calldata proposalId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        // Check if the proposal exists
        require(bytes(proposalData[proposalId].title).length > 0, "Proposal does not exist");
        // Check if the sentiment has already been analyzed
        require(!proposalData[proposalId].isAnalyzed, "Sentiment already analyzed");
        
        // Create an array to store the ciphertexts
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(proposalData[proposalId].encryptedSentiment);
        
        // Verify the decryption proof
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        // Decode the clear value
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        // Update the proposal data
        proposalData[proposalId].decryptedSentiment = decodedValue;
        proposalData[proposalId].isAnalyzed = true;
        
        // Emit the SentimentAnalyzed event
        emit SentimentAnalyzed(proposalId, decodedValue);
    }
    
    // Function to get the encrypted sentiment value for a proposal
    function getEncryptedSentiment(string calldata proposalId) external view returns (euint32) {
        // Check if the proposal exists
        require(bytes(proposalData[proposalId].title).length > 0, "Proposal does not exist");
        return proposalData[proposalId].encryptedSentiment;
    }
    
    // Function to get the proposal data
    function getProposalData(string calldata proposalId) external view returns (
        string memory title,
        uint256 publicVoteCount,
        uint256 publicCommentCount,
        string memory content,
        address proposer,
        uint256 timestamp,
        bool isAnalyzed,
        uint32 decryptedSentiment
    ) {
        // Check if the proposal exists
        require(bytes(proposalData[proposalId].title).length > 0, "Proposal does not exist");
        ProposalData storage data = proposalData[proposalId];
        
        return (
            data.title,
            data.publicVoteCount,
            data.publicCommentCount,
            data.content,
            data.proposer,
            data.timestamp,
            data.isAnalyzed,
            data.decryptedSentiment
        );
    }
    
    // Function to get all proposal IDs
    function getAllProposalIds() external view returns (string[] memory) {
        return proposalIds;
    }
    
    // Function to check if the contract is available
    function isAvailable() public pure returns (bool) {
        return true;
    }
}